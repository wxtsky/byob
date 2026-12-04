import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  _resetAgentGroupsForTests,
  actOnGroup,
  addToSessionGroup,
  agentGroups,
  GROUP_COLORS,
  hashTitle,
  listAgentGroups,
  pickColor,
} from '../session-groups.js';
import { t } from '../i18n.js';

interface FakeTab { id: number; windowId: number; groupId: number; active: boolean }
interface FakeGroup { id: number; windowId: number; title: string; color: string; collapsed: boolean }

/** Just enough of chrome.tabs / tabGroups / storage.session for grouping. */
function fakeChrome() {
  let nextGroup = 100;
  const tabs = new Map<number, FakeTab>();
  const groups = new Map<number, FakeGroup>();
  const store: Record<string, unknown> = {};
  const dropEmptyGroups = () => {
    for (const g of groups.values()) if (![...tabs.values()].some((tab) => tab.groupId === g.id)) groups.delete(g.id);
  };
  const api = {
    tabs: {
      async get(id: number) {
        const tab = tabs.get(id);
        if (!tab) throw new Error(`No tab with id: ${id}`);
        return { ...tab };
      },
      async group({ tabIds, groupId, createProperties }: { tabIds: number[]; groupId?: number; createProperties?: { windowId?: number } }) {
        // Yield first, like the real API, so concurrent callers interleave.
        await Bun.sleep(1);
        let id = groupId;
        if (id === undefined) {
          id = nextGroup++;
          groups.set(id, { id, windowId: createProperties?.windowId ?? tabs.get(tabIds[0]!)!.windowId, title: '', color: 'grey', collapsed: false });
        } else if (!groups.has(id)) {
          throw new Error(`No group with id: ${id}`);
        }
        for (const tid of tabIds) tabs.get(tid)!.groupId = id;
        dropEmptyGroups();
        return id;
      },
      async query(q: { groupId?: number } = {}) {
        return [...tabs.values()].filter((tab) => q.groupId === undefined || tab.groupId === q.groupId).map((tab) => ({ ...tab }));
      },
      async remove(ids: number | number[]) {
        for (const id of [ids].flat()) tabs.delete(id);
        dropEmptyGroups();
      },
      async update(id: number, props: { active?: boolean }) {
        Object.assign(tabs.get(id)!, props);
        return { ...tabs.get(id)! };
      },
    },
    tabGroups: {
      async get(id: number) {
        const g = groups.get(id);
        if (!g) throw new Error(`No group with id: ${id}`);
        return { ...g };
      },
      async query(q: { windowId?: number; title?: string } = {}) {
        return [...groups.values()]
          .filter((g) => (q.windowId === undefined || g.windowId === q.windowId) && (q.title === undefined || g.title === q.title))
          .map((g) => ({ ...g }));
      },
      async update(id: number, props: Partial<FakeGroup>) {
        Object.assign(groups.get(id)!, props);
        return { ...groups.get(id)! };
      },
      onRemoved: { addListener() {} },
    },
    windows: { async update() { return {}; } },
    storage: {
      session: {
        async get(key: string) { return { [key]: store[key] }; },
        async set(o: Record<string, unknown>) { Object.assign(store, o); },
      },
    },
  };
  let nextTab = 1;
  const open = (windowId = 1): number => {
    const id = nextTab++;
    tabs.set(id, { id, windowId, groupId: -1, active: false });
    return id;
  };
  return { api, tabs, groups, store, open };
}

const claude = { id: 'a1', client: 'Claude', project: 'byob' };
const codex = { id: 'b2', client: 'Codex', project: 'byob' };

describe('group colours', () => {
  it('give each title its own first choice, the same every time', () => {
    expect(hashTitle('Claude · byob')).toBe(hashTitle('Claude · byob'));
    expect(pickColor('Claude · byob', new Set())).toBe(pickColor('Claude · byob', new Set()));
    const seen = new Set(['Claude · byob', 'Codex · byob', 'Gemini · thesis', 'Copilot · app', 'Qwen · x'].map((s) => pickColor(s, new Set())));
    expect(seen.size).toBeGreaterThan(1);
  });

  it("skip colours other groups in the window already wear, red and grey last", () => {
    const first = pickColor('Claude · byob', new Set());
    expect(pickColor('Claude · byob', new Set([first]))).not.toBe(first);
    const allNice = new Set(['blue', 'orange', 'green', 'purple', 'cyan', 'pink', 'yellow']);
    expect(pickColor('Claude · byob', allNice)).toBe('red');
    expect(pickColor('Claude · byob', new Set([...allNice, 'red']))).toBe('grey');
    expect(GROUP_COLORS).toContain(pickColor('x', new Set(GROUP_COLORS)));
  });
});

describe('session tab groups', () => {
  let fake: ReturnType<typeof fakeChrome>;
  const g = globalThis as { chrome?: unknown };
  let saved: unknown;

  beforeEach(() => {
    saved = g.chrome;
    fake = fakeChrome();
    g.chrome = fake.api;
    _resetAgentGroupsForTests();
  });
  afterEach(() => {
    g.chrome = saved;
  });

  const groupOf = (tabId: number) => fake.groups.get(fake.tabs.get(tabId)!.groupId);

  it("puts each agent's tabs in a group named after it, in different colours", async () => {
    const a = fake.open();
    const b = fake.open();
    const a2 = fake.open();
    await addToSessionGroup(a, claude);
    await addToSessionGroup(b, codex);
    await addToSessionGroup(a2, claude);
    expect(groupOf(a)?.title).toBe('Claude · byob');
    expect(groupOf(b)?.title).toBe('Codex · byob');
    expect(groupOf(a2)?.id).toBe(groupOf(a)!.id);
    expect(groupOf(a)!.color).not.toBe(groupOf(b)!.color);
    expect(fake.groups.size).toBe(2);
  });

  it('creates one group, not two, when tabs of a session open at once', async () => {
    const ids = [fake.open(), fake.open(), fake.open()];
    await Promise.all(ids.map((id) => addToSessionGroup(id, codex)));
    expect(new Set(ids.map((id) => fake.tabs.get(id)!.groupId)).size).toBe(1);
    expect(fake.groups.size).toBe(1);
  });

  it('keeps using a group the user renamed', async () => {
    const a = fake.open();
    await addToSessionGroup(a, claude);
    groupOf(a)!.title = 'my research';
    const a2 = fake.open();
    await addToSessionGroup(a2, claude);
    expect(groupOf(a2)?.id).toBe(groupOf(a)!.id);
  });

  it('gives a session a group per window', async () => {
    const a = fake.open(1);
    const b = fake.open(2);
    await addToSessionGroup(a, claude);
    await addToSessionGroup(b, claude);
    expect(groupOf(a)!.id).not.toBe(groupOf(b)!.id);
    expect(groupOf(b)!.windowId).toBe(2);
  });

  it('calls without a session (an older MCP server) share the plain "byob" group', async () => {
    const a = fake.open();
    const b = fake.open();
    await addToSessionGroup(a);
    await addToSessionGroup(b, undefined);
    expect(groupOf(a)?.title).toBe('byob');
    expect(groupOf(b)?.id).toBe(groupOf(a)!.id);
  });

  it('remembers its groups across a service worker restart', async () => {
    const a = fake.open();
    await addToSessionGroup(a, claude);
    groupOf(a)!.title = 'renamed';
    _resetAgentGroupsForTests(); // in-memory state gone, storage.session kept
    const a2 = fake.open();
    await addToSessionGroup(a2, claude);
    expect(groupOf(a2)?.id).toBe(groupOf(a)!.id);
  });

  it("lists byob's groups for the popup — never the user's own", async () => {
    const mine = fake.open();
    fake.tabs.get(mine)!.groupId = 7;
    fake.groups.set(7, { id: 7, windowId: 1, title: 'Shopping', color: 'red', collapsed: false });
    const a = fake.open();
    const b = fake.open();
    const b2 = fake.open();
    await addToSessionGroup(a, claude);
    await addToSessionGroup(b, codex);
    await addToSessionGroup(b2, codex);
    const list = await listAgentGroups();
    expect(list.map((x) => [x.title, x.tabs])).toEqual([['Codex · byob', 2], ['Claude · byob', 1]]);
    expect([...(await agentGroups()).values()]).not.toContain('Shopping');
    await actOnGroup(7, 'close');
    expect(fake.tabs.has(mine)).toBe(true);
  });

  it('popup buttons fold, show and close a group', async () => {
    const a = fake.open();
    const a2 = fake.open();
    await addToSessionGroup(a, claude);
    await addToSessionGroup(a2, claude);
    const id = groupOf(a)!.id;
    await actOnGroup(id, 'toggle');
    expect(fake.groups.get(id)!.collapsed).toBe(true);
    await actOnGroup(id, 'show');
    expect(fake.groups.get(id)!.collapsed).toBe(false);
    expect(fake.tabs.get(a)!.active).toBe(true);
    await actOnGroup(id, 'close');
    expect(fake.tabs.size).toBe(0);
    expect(await listAgentGroups()).toEqual([]);
  });
});

describe('popup strings', () => {
  it('follow the browser language', () => {
    expect(t('tabs', { n: 3 }, 'en')).toBe('3 tabs');
    expect(t('tabs', { n: 3 }, 'zh')).toBe('3 个标签页');
    expect(t('needsYou', { who: 'Codex · byob' }, 'zh')).toBe('Codex · byob 需要你');
    expect(t('closeSure', { n: 2 }, 'en')).toBe('Close 2?');
  });
});
