/**
 * This MCP server's session as the extension sees it: which AI tool, which
 * project. Sent with every call (see SessionInfo in @byob/shared) so the
 * session gets a tab group of its own — "Claude · byob", "Codex · thesis" —
 * in a colour of its own.
 *
 * Project: the client's first root when it offers roots (VS Code, Gemini,
 * Qwen…), else the folder the client started this server in (CLI agents
 * start it in the project). BYOB_GROUP replaces the whole title.
 */
import * as crypto from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeSession, type SessionInfo } from '@byob/shared';
import { callLimitSec, clientLabel, type ClientInfo } from './client.js';

/** A folder's name, unless it says nothing (filesystem root, home). */
export function projectName(dir: string | undefined, home = os.homedir()): string | undefined {
  if (!dir) return undefined;
  const p = path.resolve(dir);
  if (p === path.parse(p).root || p === path.resolve(home)) return undefined;
  return path.basename(p) || undefined;
}

export function projectFromRoot(root: { uri?: unknown; name?: unknown } | undefined, home = os.homedir()): string | undefined {
  if (!root) return undefined;
  if (typeof root.name === 'string' && root.name.trim()) return root.name.trim();
  if (typeof root.uri !== 'string') return undefined;
  try {
    return projectName(fileURLToPath(root.uri), home);
  } catch {
    return undefined;
  }
}

const ROOTS_WAIT_MS = 1500;

const id = crypto.randomUUID().slice(0, 8);
let client: string | undefined;
let limitSec: number | undefined;
let project: string | undefined = projectName(process.cwd());
let roots: Promise<void> | null = null;

export function noteClient(info: ClientInfo | undefined): void {
  client = clientLabel(info);
  limitSec = callLimitSec(info);
}

/** Seconds the client waits for one tool call, when it has a fixed limit (client.ts). */
export function callLimit(): number | undefined {
  return limitSec;
}

/** Ask the client for its roots once; a slow or failing answer keeps the cwd. */
export function noteRoots(list: () => Promise<{ roots: Array<{ uri?: unknown; name?: unknown }> }>): void {
  roots = (async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const r = await Promise.race([
        list(),
        new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('roots timeout')), ROOTS_WAIT_MS))),
      ]);
      const name = projectFromRoot(r.roots?.[0]);
      if (name) project = name;
    } catch {
      // keep the cwd-based name
    } finally {
      clearTimeout(timer);
    }
  })();
}

export async function currentSession(): Promise<SessionInfo> {
  if (roots) await roots;
  return normalizeSession({ id, client, project, title: process.env.BYOB_GROUP }) ?? { id };
}
