/**
 * End-to-end: several agents on one browser. Each MCP server is a session
 * named after its client and project, and gets a tab group of its own —
 * "Claude · byob", "Codex · byob" — instead of one shared "byob" group.
 * Clients that don't re-read their tool list (Codex) get every tool at once.
 * Run: BYOB_E2E=1 bun test e2e
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { startE2E, type E2E, type McpSession } from './harness';

const RUN = !!process.env.BYOB_E2E;
let e: E2E;
let codex: McpSession;
const T = 60_000;

const tabOf = (text: string): number => Number(/Tab (\d+)/.exec(text)![1]);

async function ok(s: Pick<McpSession, 'call'>, name: string, args: Record<string, unknown> = {}) {
  const r = await s.call(name, args);
  if (r.isError) throw new Error(`${name} failed: ${r.text}`);
  return r;
}

/** browser_tabs list → tabId → its group title ("… (active, group: Claude · byob)"). */
async function groupsOf(s: Pick<McpSession, 'call'>): Promise<Map<number, string | undefined>> {
  const r = await ok(s, 'browser_tabs', { action: 'list' });
  const lines = r.text.split('\n');
  const out = new Map<number, string | undefined>();
  for (const l of lines) {
    const m = /\[(\d+)\]/.exec(l);
    if (m) out.set(Number(m[1]), /group: ([^,)\]]+)/.exec(l)?.[1]?.trim());
  }
  return out;
}

describe.skipIf(!RUN)('byob e2e: sessions', () => {
  beforeAll(async () => {
    e = await startE2E();
    codex = await e.connect({ clientName: 'codex-mcp-client' });
  }, 180_000);
  afterAll(async () => { await e?.close(); });

  test('Codex sees every tool from the start; Claude Code starts with the core set', async () => {
    const codexTools = (await codex.listTools()).map((t) => t.name);
    expect(codexTools).toContain('browser_network');
    expect(codexTools).toContain('browser_userscript');
    expect(codexTools).not.toContain('browser_enable_tools');
    const claudeTools = (await e.listTools()).map((t) => t.name);
    expect(claudeTools).toContain('browser_enable_tools');
    expect(claudeTools).not.toContain('browser_network');
  }, T);

  test("each agent's tabs go into a group named after it", async () => {
    const mine = tabOf((await ok(e, 'browser_navigate', { url: `${e.origin}/form.html` })).text);
    const theirs = tabOf((await ok(codex, 'browser_navigate', { url: `${e.origin}/page2.html` })).text);
    const more = tabOf((await ok(codex, 'browser_navigate', { url: `${e.origin}/index.html`, newTab: true })).text);
    const groups = await groupsOf(e);
    expect(groups.get(mine)).toBe('Claude · byob');
    expect(groups.get(theirs)).toBe('Codex · byob');
    expect(groups.get(more)).toBe('Codex · byob');
  }, T);

  test('BYOB_GROUP names the group outright', async () => {
    const named = await e.connect({ mcpEnv: { BYOB_GROUP: 'Research' } });
    const tab = tabOf((await ok(named, 'browser_navigate', { url: `${e.origin}/page2.html` })).text);
    expect((await groupsOf(e)).get(tab)).toBe('Research');
    await named.close();
  }, T);
});
