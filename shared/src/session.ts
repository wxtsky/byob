/**
 * Who a browser call comes from: the AI tool running the MCP server and the
 * project it works in. The MCP server sends this with every call; the
 * extension names and colours that session's tab group after it, and the
 * toolbar popup shows it next to each action. Several agents at once (Claude
 * in one repo, Codex in another) each get their own group.
 */
export interface SessionInfo {
  /** Random, one per MCP server process. */
  id: string;
  /** Friendly name of the AI tool ("Claude", "Codex"), from MCP clientInfo. */
  client?: string;
  /** Project folder name: the client's first root, else the server's cwd. */
  project?: string;
  /** BYOB_GROUP: a tab-group title the user chose; wins over client · project. */
  title?: string;
}

/** Title used when a call carries no session (an older MCP server). */
export const DEFAULT_GROUP_TITLE = 'byob';
const MAX_TITLE = 32;

function clip(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  // Shown in Chrome's tab strip and the popup: one line, no control characters.
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  const chars = [...s];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : s;
}

/** Whatever arrived over the wire → a SessionInfo, or undefined. */
export function normalizeSession(v: unknown): SessionInfo | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const id = clip(o.id, 40);
  if (!id) return undefined;
  const out: SessionInfo = { id };
  const client = clip(o.client, 24);
  const project = clip(o.project, 40);
  const title = clip(o.title, MAX_TITLE);
  if (client) out.client = client;
  if (project) out.project = project;
  if (title) out.title = title;
  return out;
}

/** The tab-group title for a session: "Claude · byob", "Codex", or "byob". */
export function sessionTitle(s: SessionInfo | undefined): string {
  if (!s) return DEFAULT_GROUP_TITLE;
  if (s.title) return s.title;
  const parts = [s.client, s.project].filter((p): p is string => !!p);
  return clip(parts.join(' · '), MAX_TITLE) ?? DEFAULT_GROUP_TITLE;
}
