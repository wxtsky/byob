import { afterEach, describe, expect, test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from './server.js';

const EXTRA = ['browser_network', 'browser_emulate', 'browser_inspect', 'browser_clipboard', 'browser_download_images', 'browser_downloads', 'browser_record', 'browser_userscript'];

let clients: Client[] = [];
afterEach(async () => {
  for (const c of clients) await c.close();
  clients = [];
});

async function connectAs(name: string, env: NodeJS.ProcessEnv = {}) {
  const { connect } = buildServer({ BYOB_ALLOW_EVAL: '1', ...env });
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '1.0.0' });
  await Promise.all([connect(serverSide), client.connect(clientSide)]);
  clients.push(client);
  const tools = (await client.listTools()).tools;
  return { client, tools, names: tools.map((t) => t.name) };
}

describe('server', () => {
  test('tells every client how to use byob (server instructions)', async () => {
    const { client } = await connectAs('claude-code');
    const instructions = client.getInstructions() ?? '';
    expect(instructions).toContain('browser_snapshot');
    expect(instructions).toContain('browser_wait {user');
    expect(instructions.length).toBeLessThan(2000);
  });

  test('a client that refreshes its tool list starts with the core tools', async () => {
    const { names } = await connectAs('claude-code');
    expect(names).toContain('browser_enable_tools');
    for (const n of EXTRA) expect(names).not.toContain(n);
  });

  test('Codex, Qwen and unknown clients see every tool from the start', async () => {
    for (const name of ['codex-mcp-client', 'qwen-code-mcp-client', 'some-new-agent']) {
      const { names } = await connectAs(name);
      for (const n of EXTRA) expect(names).toContain(n);
      expect(names).not.toContain('browser_enable_tools');
    }
  });

  test('BYOB_TOOLS still decides for any client', async () => {
    expect((await connectAs('codex-mcp-client', { BYOB_TOOLS: 'core' })).names).toContain('browser_enable_tools');
    expect((await connectAs('claude-code', { BYOB_TOOLS: 'full' })).names).toContain('browser_network');
  });

  test('no JSON pointers in any schema: browser_drag.to is spelled out', async () => {
    const { tools } = await connectAs('codex-mcp-client');
    expect(JSON.stringify(tools)).not.toContain('$ref');
    const drag = tools.find((t) => t.name === 'browser_drag')!.inputSchema as { properties: Record<string, unknown> };
    expect(drag.properties.to).toEqual(drag.properties.from);
  });
});
