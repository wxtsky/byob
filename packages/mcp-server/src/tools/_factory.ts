import type { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodObject, ZodRawShape } from 'zod';
import { Routes, type Tools } from '@byob/shared';
import { bridgeNotice, bridgePost, ensureBridge } from '../bridge-client.js';
import { asErrorEnvelope } from '../error-mapper.js';
import { budget, renderError, type Rendered } from '../format.js';
import { clean, errorData, fitJson, MAX_RESULT_META } from '../json-output.js';
import type { OutputMode } from '../mode.js';
import { fitCallLimit } from '../client.js';
import { callLimit, currentSession } from '../session.js';
import { forgetTab, getWorkingTab, isOwnedTab, markOwned, noteTab } from '../state.js';

type Args = Record<string, any>;

/**
 * How a tool picks its tab when the agent doesn't pass tabId:
 *  - 'working': the session's working tab (unless a ref names its own tab)
 *  - 'navigate': the working tab only if this session opened it — never
 *    navigate the user's own tab away from under them
 *  - 'none': no default (the handler decides)
 */
export type TabPolicy = 'working' | 'navigate' | 'none';

export interface ToolSpec {
  name: string;
  title: string;
  description: string;
  input: ZodObject<ZodRawShape>;
  command: string;
  route?: string;
  tab?: TabPolicy;
  /** Bridge timeout for this call. */
  timeoutSec?: (args: Args) => number;
  /** Registered at all? (browser_evaluate is off with BYOB_ALLOW_EVAL=0.) */
  enabled?: () => boolean;
  /** Extra tool: hidden until browser_enable_tools turns its group on. */
  group?: Tools.ExtraToolGroup;
  /** Validate / rewrite arguments on the Node side before they're sent. */
  prepare?: (args: Args) => Args | Promise<Args>;
  /** Text for the model; `data` when the JSON form isn't just the raw result. */
  render: (result: Args, args: Args) => Rendered;
  /** Fully custom execution (browser_batch); bypasses the bridge call. */
  run?: (args: Args, signal: AbortSignal | undefined, mode: OutputMode) => Promise<Outcome>;
  /** JSON output only: the result's shape, appended to the description. */
  returns?: string;
  /** JSON output only: defaults for arguments the script left out. */
  scriptDefaults?: Args;
  readOnly?: boolean;
  /** Inside browser_batch, keep only the first lines (summary + effects). */
  compactInBatch?: boolean;
  /** `url` means "open this URL" (not a match pattern, as in browser_wait). */
  opensUrl?: boolean;
  /** Max rendered characters before the rest is parked in a file. */
  maxOutput?: number;
}

export type Outcome = Rendered & { isError?: boolean };

export class ToolError extends Error {
  constructor(public readonly envelope: Args) {
    super(String(envelope.message));
  }
}

/**
 * Working tabs that a URL-opening call is loading right now. A script that
 * opens several URLs at once (Promise.all) would otherwise send every one of
 * them to the same reused tab, each replacing the page of the one before.
 * While the working tab is claimed, the next URL gets a tab of its own.
 */
const loadingWorking = new Set<number>();

interface Injected { args: Args; injected: boolean; claimed?: number }

function claim(args: Args, working: number): Injected {
  loadingWorking.add(working);
  return { args: { ...args, tabId: working }, injected: true, claimed: working };
}

function injectTab(spec: ToolSpec, args: Args): Injected {
  if (args.tabId !== undefined) return { args, injected: false };
  const working = getWorkingTab();
  if (working === undefined) return { args, injected: false };
  const policy = spec.tab ?? 'working';
  if (policy === 'none') return { args, injected: false };
  // A ref already identifies its tab; forcing the working tab could only
  // produce a "ref belongs to another tab" error.
  if (args.ref !== undefined || args.within !== undefined) return { args, injected: false };
  if (args.from?.ref !== undefined || args.to?.ref !== undefined) return { args, injected: false };
  if (policy === 'navigate') {
    if (args.action && args.action !== 'goto') {
      // back / forward / reload on a tab the user owns could throw away their
      // unsaved work; that needs an explicit tabId.
      if (!isOwnedTab(working)) {
        throw new ToolError({
          error: 'invalid_argument',
          message: `browser_navigate ${args.action}: the working tab ${working} wasn't opened by this session.`,
          hint: `Pass tabId: ${working} if you really mean the user's tab.`,
        });
      }
      return { args: { ...args, tabId: working }, injected: true };
    }
    return isOwnedTab(working) && !args.newTab && !loadingWorking.has(working) ? claim(args, working) : { args, injected: false };
  }
  // Tools that open a URL reuse the working tab only when it's ours and free.
  if (spec.opensUrl && args.url !== undefined) {
    return isOwnedTab(working) && !loadingWorking.has(working) ? claim(args, working) : { args, injected: false };
  }
  return { args: { ...args, tabId: working }, injected: true };
}

/** Call the extension for one tool; returns the raw result or throws ToolError. */
export async function execute(spec: ToolSpec, rawArgs: Args, signal?: AbortSignal): Promise<Args> {
  let args = spec.prepare ? await spec.prepare({ ...rawArgs }) : { ...rawArgs };
  const fit = fitCallLimit(args, callLimit());
  args = fit.args;
  // Before the working tab is injected: a restarted Chrome reuses tab IDs.
  ensureBridge();
  if ((spec.tab ?? 'working') === 'navigate' && args.action && args.action !== 'goto' && args.tabId === undefined && getWorkingTab() === undefined) {
    throw new ToolError({
      error: 'invalid_argument',
      message: `browser_navigate ${args.action}: no working tab yet.`,
      hint: 'Pass tabId (see browser_tabs).',
    });
  }
  const first = injectTab(spec, args);
  args = first.args;
  try {
    return await send(spec, args, first, signal);
  } catch (e) {
    if (fit.capped && e instanceof ToolError && e.envelope.error === 'timeout') {
      e.envelope.hint = `This AI tool stops waiting for a tool call after ${callLimit()} s, so byob waits ${args.timeoutSec ?? Number(args.ms) / 1000} s at a time: call again to keep waiting.`;
    }
    throw e;
  } finally {
    if (first.claimed !== undefined) loadingWorking.delete(first.claimed);
  }
}

async function send(spec: ToolSpec, args: Args, first: Injected, signal?: AbortSignal): Promise<Args> {
  // Names this session's tab group in the browser (session.ts).
  const session = await currentSession();
  for (let attempt = 0; ; attempt++) {
    const timeoutSec = spec.timeoutSec?.(args) ?? 90;
    const route = spec.route ?? Routes.call;
    const body = route === Routes.call ? { command: spec.command, params: args, timeoutSec, session } : { ...args, timeoutSec };
    const { status, body: res } = await bridgePost<Args>(route, body, { signal });
    if (status < 400) {
      if (typeof res.tabId === 'number') {
        if (res.closed) forgetTab(res.tabId);
        else noteTab(res.tabId, { opened: res.opened === true });
      }
      // Tabs the page opened because of our action are ours to drive too.
      for (const t of res.effects?.newTabs ?? []) markOwned(t.tabId);
      return res;
    }
    const env = asErrorEnvelope(res, `bridge ${status}`);
    // The remembered working tab was closed: forget it. Only opening a URL
    // may carry on (in a new tab); anything else would silently land on the
    // user's active tab.
    if (attempt === 0 && first.injected && env.error === 'tab_closed' && spec.opensUrl && args.url !== undefined) {
      forgetTab(args.tabId);
      const { tabId: _drop, ...rest } = args;
      void _drop;
      args = rest;
      continue;
    }
    if (first.injected && env.error === 'tab_closed') {
      forgetTab(args.tabId);
      env.message = `The working tab ${args.tabId} is gone. ${env.message}`;
      env.hint = 'browser_tabs lists open tabs; pass tabId or select one.';
    }
    throw new ToolError(env);
  }
}

/** Errors thrown on the Node side (prepare hooks) carry `code` / `hint`. */
export function toEnvelope(e: unknown): Args {
  if (e instanceof ToolError) return e.envelope;
  const x = e as { code?: unknown; hint?: unknown; message?: unknown };
  return {
    error: typeof x?.code === 'string' ? x.code : 'unknown',
    message: e instanceof Error ? e.message : String(e),
    ...(typeof x?.hint === 'string' ? { hint: x.hint } : {}),
  };
}

/** Arguments a script left out, filled from the tool's scriptDefaults. */
export function withScriptDefaults(spec: ToolSpec, args: Args): Args {
  if (!spec.scriptDefaults) return args;
  const out = { ...args };
  for (const [k, v] of Object.entries(spec.scriptDefaults)) if (out[k] === undefined) out[k] = v;
  return out;
}

/** One tool call; `data` is filled in for JSON output. */
export async function runOnce(spec: ToolSpec, args: Args, signal: AbortSignal | undefined, mode: OutputMode): Promise<Outcome> {
  try {
    if (spec.run) return await spec.run(args, signal, mode);
    if (mode === 'json') args = withScriptDefaults(spec, args);
    const res = await execute(spec, args, signal);
    const out = spec.render(res, args);
    return mode === 'json' ? { ...out, data: out.data ?? (clean(res) as Args) } : out;
  } catch (e) {
    const env = toEnvelope(e);
    return { text: renderError(env), data: errorData(env), isError: true };
  }
}

export async function runTool(spec: ToolSpec, args: Args, signal?: AbortSignal, mode: OutputMode = 'text'): Promise<Outcome> {
  const r = await runOnce(spec, args, signal, mode);
  const notice = await bridgeNotice();
  if (mode === 'json') {
    const data = { ...(notice ? { notice } : {}), ...(r.data ?? {}) };
    return { ...r, text: fitJson(spec.name, data) };
  }
  const text = budget(spec.name, r.text, spec.maxOutput);
  return { ...r, text: notice ? `${notice}\n${text}` : text };
}

export function register(server: McpServer, spec: ToolSpec, mode: OutputMode = 'text'): RegisteredTool | undefined {
  if (spec.enabled && !spec.enabled()) return undefined;
  const json = mode === 'json';
  return server.registerTool(
    spec.name,
    {
      title: spec.title,
      // Code Mode loads definitions on demand, so the shape costs nothing per turn.
      description: json && spec.returns ? `${spec.description} Returns ${spec.returns}` : spec.description,
      inputSchema: spec.input.shape,
      ...(spec.readOnly ? { annotations: { readOnlyHint: true } } : {}),
      ...(json ? { _meta: MAX_RESULT_META } : {}),
    },
    async (args: Args, extra: { signal: AbortSignal }) => {
      const r = await runTool(spec, args, extra.signal, mode);
      const content: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }> = [
        { type: 'text', text: r.text },
      ];
      for (const img of r.images ?? []) content.push({ type: 'image', data: img.data, mimeType: img.mimeType });
      return r.isError ? { isError: true, content } : { content };
    },
  );
}
