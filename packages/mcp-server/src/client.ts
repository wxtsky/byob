/**
 * The AI tool on the other end, from the MCP initialize request.
 *
 * Its clientInfo names the session's tab group ("Claude", "Codex") and tells
 * whether hiding tools until browser_enable_tools is safe: that only works
 * when the client re-reads its tool list on notifications/tools/list_changed.
 * Checked in each client's own code (2026-12): Claude Code, Gemini CLI and
 * Copilot CLI do; Codex (0.163) only logs the notification and Qwen Code
 * (0.14) never registers a handler — there the extra tools would stay
 * invisible, so those and any client not known to refresh get every tool.
 */
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';

export interface ClientInfo {
  name?: string;
  title?: string;
  version?: string;
}

export interface ClientHello {
  clientInfo?: ClientInfo;
  capabilities?: Record<string, unknown>;
}

/** clientInfo.name → the name people know the tool by. */
const KNOWN: Array<[RegExp, string]> = [
  [/^claude-code\b/i, 'Claude'],
  [/^claude-ai\b|^claude[ -]desktop\b/i, 'Claude'],
  [/^codex\b/i, 'Codex'],
  [/^gemini\b/i, 'Gemini'],
  [/^qwen\b/i, 'Qwen'],
  [/^github-copilot\b|^copilot\b/i, 'Copilot'],
  [/^visual studio code\b|^vscode\b/i, 'VS Code'],
  [/^cursor\b/i, 'Cursor'],
  [/^windsurf\b|^codeium\b/i, 'Windsurf'],
  [/^cline\b/i, 'Cline'],
  [/^roo\b/i, 'Roo'],
  [/^opencode\b/i, 'OpenCode'],
  [/^zed\b/i, 'Zed'],
  [/^kimi\b/i, 'Kimi'],
  [/^droid\b|^factory\b/i, 'Droid'],
  [/^codebuddy\b/i, 'CodeBuddy'],
  [/^kiro\b/i, 'Kiro'],
  [/^trae\b/i, 'Trae'],
  [/^antigravity\b/i, 'Antigravity'],
  [/^goose\b/i, 'Goose'],
  [/^warp\b/i, 'Warp'],
];

/** "Claude", "Codex", … — or the client's own title / tidied name. */
export function clientLabel(info: ClientInfo | undefined): string | undefined {
  const name = info?.name?.trim() ?? '';
  for (const [re, label] of KNOWN) if (re.test(name)) return label;
  const title = info?.title?.trim();
  if (title) return title;
  const tidy = name
    .replace(/[-_ ]?(mcp[-_ ]?)?client$/i, '')
    .replace(/[-_ ]mcp$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  return tidy ? tidy[0]!.toUpperCase() + tidy.slice(1) : undefined;
}

/** Clients verified to refresh their tool list on list_changed. */
const REFRESHES = [/^claude-code\b/i, /^gemini-cli\b/i, /^github-copilot\b/i, /^visual studio code\b/i];

export function refreshesToolList(info: ClientInfo | undefined): boolean {
  const name = info?.name ?? '';
  return REFRESHES.some((re) => re.test(name));
}

/**
 * Clients that stop waiting for a tool call after a fixed time, in seconds:
 * Codex (tool_timeout_sec, 60 by default) and Cline (the server's "timeout",
 * 60 by default). A wait longer than that would end in the client's own
 * timeout error instead of byob's answer.
 */
const CALL_LIMIT: Array<[RegExp, number]> = [
  [/^codex\b/i, 60],
  [/^cline\b/i, 60],
];

export function callLimitSec(info: ClientInfo | undefined): number | undefined {
  const name = info?.name ?? '';
  return CALL_LIMIT.find(([re]) => re.test(name))?.[1];
}

/**
 * Keep a call's own waiting (timeoutSec, browser_wait's ms) ten seconds
 * inside the client's limit, so byob answers first — "still waiting for the
 * user", "timed out waiting for …" — and the agent can simply call again.
 */
export function fitCallLimit<T extends Record<string, unknown>>(args: T, limitSec: number | undefined): { args: T; capped: boolean } {
  if (limitSec === undefined) return { args, capped: false };
  const room = Math.max(5, limitSec - 10);
  const out: Record<string, unknown> = { ...args };
  let capped = false;
  if (typeof out.timeoutSec === 'number' && out.timeoutSec > room) {
    out.timeoutSec = room;
    capped = true;
  }
  if (typeof out.ms === 'number' && out.ms > room * 1000) {
    out.ms = room * 1000;
    capped = true;
  }
  return { args: out as T, capped };
}

/**
 * Call `onHello` with the initialize request's params before the SDK
 * answers it — and so before the client can ask for the tool list. Works
 * by wrapping start(): the SDK installs onmessage first, then starts.
 */
export function onClientHello<T extends Transport>(transport: T, onHello: (hello: ClientHello) => void): T {
  const start = transport.start.bind(transport);
  transport.start = async () => {
    const inner = transport.onmessage;
    transport.onmessage = (message, extra) => {
      const m = message as { method?: unknown; params?: ClientHello };
      if (m.method === 'initialize') {
        try {
          onHello(m.params ?? {});
        } catch {
          // Adapting is best effort; the handshake must go through regardless.
        }
      }
      inner?.(message, extra);
    };
    return start();
  };
  return transport;
}
