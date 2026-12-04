/**
 * One Chrome tab group per agent session, named after it — "Claude · byob",
 * "Codex · thesis" (see sessionTitle in @byob/shared) — and coloured apart
 * from the other groups in its window, so with several agents at work you
 * can tell whose tabs are whose. Calls from an older MCP server, which
 * carry no session, keep using the plain "byob" group.
 *
 * Which groups are byob's is remembered in chrome.storage.session (it
 * outlives the service worker, not the browser): by record, so a group
 * the user renamed is still recognised and still used. The toolbar popup
 * lists these groups and can show, fold or close them.
 */
import { DEFAULT_GROUP_TITLE, sessionTitle, type SessionInfo } from '@byob/shared';

export const GROUP_COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'] as const;
export type GroupColor = (typeof GROUP_COLORS)[number];

/** Picked from by hash; red and grey only when these are all taken (they read as "error" / "inactive"). */
const PREFERRED: readonly GroupColor[] = ['blue', 'orange', 'green', 'purple', 'cyan', 'pink', 'yellow'];
const LAST_RESORT: readonly GroupColor[] = ['red', 'grey'];

/** FNV-1a: the same title gets the same first-choice colour every day. */
export function hashTitle(s: string): number {
  let h = 0x811c9dc5;
  for (const ch of s) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The title's own colour, unless another group in the window already wears it. */
export function pickColor(title: string, taken: ReadonlySet<string>): GroupColor {
  const start = hashTitle(title) % PREFERRED.length;
  for (let i = 0; i < PREFERRED.length; i++) {
    const c = PREFERRED[(start + i) % PREFERRED.length]!;
    if (!taken.has(c)) return c;
  }
  return LAST_RESORT.find((c) => !taken.has(c)) ?? PREFERRED[start]!;
}

interface GroupRecord {
  /** The title byob gave it (the user may have renamed the group since). */
  title: string;
  windowId: number;
  lastUsed: number;
}

const STORE_KEY = 'byobGroups';
let registry: Map<number, GroupRecord> | null = null;

async function load(): Promise<Map<number, GroupRecord>> {
  if (registry) return registry;
  let stored: Record<string, GroupRecord> = {};
  try {
    stored = ((await chrome.storage.session.get(STORE_KEY))[STORE_KEY] ?? {}) as Record<string, GroupRecord>;
  } catch {
    // no session storage: keep the records in memory only
  }
  registry ??= new Map(Object.entries(stored).map(([id, rec]) => [Number(id), rec]));
  return registry;
}

function persist(): void {
  if (!registry) return;
  void chrome.storage.session?.set({ [STORE_KEY]: Object.fromEntries(registry) }).catch(() => {});
}

/** One at a time per key: two calls must not each create "Claude · byob". */
const queues = new Map<string, Promise<void>>();
function serial(key: string, fn: () => Promise<void>): Promise<void> {
  const run = (queues.get(key) ?? Promise.resolve()).then(fn);
  const tail = run.catch(() => {});
  queues.set(key, tail);
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return run;
}

/** The session's group in this window: ours by record, else one already titled so. */
async function findGroup(reg: Map<number, GroupRecord>, windowId: number, title: string): Promise<number | undefined> {
  for (const [id, rec] of reg) {
    if (rec.title !== title) continue;
    const g = await chrome.tabGroups.get(id).catch(() => null);
    if (!g) {
      reg.delete(id);
      continue;
    }
    rec.windowId = g.windowId; // the user may have dragged it to another window
    if (g.windowId === windowId) return id;
  }
  const [same] = await chrome.tabGroups.query({ windowId, title }).catch(() => []);
  return same?.id;
}

/** Put an agent-opened tab into its session's group (best effort). */
export async function addToSessionGroup(tabId: number, session?: SessionInfo): Promise<void> {
  if (!chrome.tabGroups || !chrome.tabs.group) return;
  try {
    const { windowId } = await chrome.tabs.get(tabId);
    const title = sessionTitle(session);
    await serial(`${windowId}\n${title}`, async () => {
      const reg = await load();
      let groupId = await findGroup(reg, windowId, title);
      if (groupId === undefined) {
        const taken = new Set((await chrome.tabGroups.query({ windowId })).map((g) => g.color as string));
        groupId = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });
        await chrome.tabGroups.update(groupId, { title, color: pickColor(title, taken), collapsed: false });
      } else {
        await chrome.tabs.group({ tabIds: [tabId], groupId });
      }
      reg.set(groupId, { title, windowId, lastUsed: Date.now() });
      persist();
    });
  } catch (e) {
    console.warn('[byob/groups] grouping failed (non-fatal):', e);
  }
}

/** byob's groups (and old plain "byob" ones): id → current title. */
export async function agentGroups(): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!chrome.tabGroups) return out;
  const reg = await load();
  for (const g of await chrome.tabGroups.query({}).catch(() => [] as chrome.tabGroups.TabGroup[])) {
    if (reg.has(g.id) || g.title === DEFAULT_GROUP_TITLE) out.set(g.id, g.title || reg.get(g.id)?.title || DEFAULT_GROUP_TITLE);
  }
  return out;
}

export interface AgentGroupView {
  groupId: number;
  windowId: number;
  /** The title as shown now (the user may have renamed it). */
  title: string;
  /** The session title byob gave it — what activity entries carry. */
  session: string;
  color: string;
  collapsed: boolean;
  tabs: number;
  lastUsed: number;
}

/** For the popup: byob's groups, most recently used first. */
export async function listAgentGroups(): Promise<AgentGroupView[]> {
  if (!chrome.tabGroups) return [];
  const reg = await load();
  const groups = await chrome.tabGroups.query({}).catch(() => [] as chrome.tabGroups.TabGroup[]);
  const tabs = await chrome.tabs.query({}).catch(() => [] as chrome.tabs.Tab[]);
  const count = new Map<number, number>();
  for (const t of tabs) if (t.groupId >= 0) count.set(t.groupId, (count.get(t.groupId) ?? 0) + 1);
  return groups
    .filter((g) => reg.has(g.id) || g.title === DEFAULT_GROUP_TITLE)
    .map((g) => ({
      groupId: g.id,
      windowId: g.windowId,
      title: g.title || reg.get(g.id)?.title || DEFAULT_GROUP_TITLE,
      session: reg.get(g.id)?.title ?? (g.title || DEFAULT_GROUP_TITLE),
      color: g.color,
      collapsed: g.collapsed,
      tabs: count.get(g.id) ?? 0,
      lastUsed: reg.get(g.id)?.lastUsed ?? 0,
    }))
    .sort((a, b) => b.lastUsed - a.lastUsed);
}

export type GroupAction = 'show' | 'toggle' | 'close';

/** Popup buttons. Only byob's own groups: never a group the user made. */
export async function actOnGroup(groupId: number, action: GroupAction): Promise<void> {
  if (!(await agentGroups()).has(groupId)) return;
  const tabs = await chrome.tabs.query({ groupId });
  if (action === 'close') {
    const ids = tabs.map((t) => t.id).filter((id): id is number => id !== undefined);
    if (ids.length) await chrome.tabs.remove(ids);
    return;
  }
  if (action === 'toggle') {
    const g = await chrome.tabGroups.get(groupId);
    await chrome.tabGroups.update(groupId, { collapsed: !g.collapsed });
    return;
  }
  const tab = tabs.find((t) => t.active) ?? tabs[0];
  if (tab?.id === undefined) return;
  await chrome.tabGroups.update(groupId, { collapsed: false }).catch(() => {});
  await chrome.windows.update(tab.windowId, { focused: true });
  await chrome.tabs.update(tab.id, { active: true });
}

let started = false;

/** Forget groups as Chrome removes them. */
export function startAgentGroups(): void {
  if (started || !chrome.tabGroups?.onRemoved) return;
  started = true;
  chrome.tabGroups.onRemoved.addListener((g) => {
    void load().then((reg) => {
      if (reg.delete(g.id)) persist();
    });
  });
}

/** Test-only. */
export function _resetAgentGroupsForTests(): void {
  registry = null;
  queues.clear();
  started = false;
}
