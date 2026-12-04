import { describe, expect, test } from 'bun:test';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { callLimitSec, clientLabel, fitCallLimit, onClientHello, refreshesToolList } from './client.js';

describe('client', () => {
  test('clientLabel knows the common tools by their clientInfo.name', () => {
    expect(clientLabel({ name: 'claude-code', version: '2.1.336' })).toBe('Claude');
    expect(clientLabel({ name: 'codex-mcp-client', title: 'Codex' })).toBe('Codex');
    expect(clientLabel({ name: 'gemini-cli-mcp-client' })).toBe('Gemini');
    expect(clientLabel({ name: 'qwen-code-mcp-client' })).toBe('Qwen');
    expect(clientLabel({ name: 'github-copilot-developer' })).toBe('Copilot');
    expect(clientLabel({ name: 'Visual Studio Code' })).toBe('VS Code');
    expect(clientLabel({ name: 'cursor-vscode' })).toBe('Cursor');
  });

  test('clientLabel falls back to the title, then a tidied name', () => {
    expect(clientLabel({ name: 'acme-agent', title: 'Acme' })).toBe('Acme');
    expect(clientLabel({ name: 'acme-agent-mcp-client' })).toBe('Acme agent');
    expect(clientLabel({ name: 'foo_bar' })).toBe('Foo bar');
    expect(clientLabel({ name: '' })).toBeUndefined();
    expect(clientLabel(undefined)).toBeUndefined();
  });

  test('only clients known to re-read their tool list may have tools hidden', () => {
    expect(refreshesToolList({ name: 'claude-code' })).toBe(true);
    expect(refreshesToolList({ name: 'gemini-cli-mcp-client' })).toBe(true);
    expect(refreshesToolList({ name: 'github-copilot-developer' })).toBe(true);
    expect(refreshesToolList({ name: 'codex-mcp-client' })).toBe(false);
    expect(refreshesToolList({ name: 'qwen-code-mcp-client' })).toBe(false);
    expect(refreshesToolList({ name: 'something-new' })).toBe(false);
    expect(refreshesToolList(undefined)).toBe(false);
  });

  test('clients with a fixed per-call limit are known', () => {
    expect(callLimitSec({ name: 'codex-mcp-client' })).toBe(60);
    expect(callLimitSec({ name: 'Cline' })).toBe(60);
    expect(callLimitSec({ name: 'claude-code' })).toBeUndefined();
    expect(callLimitSec({ name: 'gemini-cli-mcp-client' })).toBeUndefined();
    expect(callLimitSec(undefined)).toBeUndefined();
  });

  test('waits are kept inside that limit, and only there', () => {
    expect(fitCallLimit({ user: 'Sign in', timeoutSec: 300 }, 60)).toEqual({ args: { user: 'Sign in', timeoutSec: 50 }, capped: true });
    expect(fitCallLimit({ ms: 120_000, timeoutSec: 30 }, 60)).toEqual({ args: { ms: 50_000, timeoutSec: 30 }, capped: true });
    expect(fitCallLimit({ timeoutSec: 30 }, 60)).toEqual({ args: { timeoutSec: 30 }, capped: false });
    expect(fitCallLimit({ timeoutSec: 300 }, undefined)).toEqual({ args: { timeoutSec: 300 }, capped: false });
  });

  test('onClientHello sees initialize before the SDK handles it, and passes every message on', async () => {
    const seen: string[] = [];
    const delivered: unknown[] = [];
    const transport: Transport = {
      async start() {},
      async send() {},
      async close() {},
    };
    let hello: unknown;
    onClientHello(transport, (h) => {
      hello = h.clientInfo;
      seen.push('hello');
    });
    // What Protocol.connect does: set onmessage, then start.
    transport.onmessage = (m) => {
      seen.push('sdk');
      delivered.push(m);
    };
    await transport.start();
    const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'codex-mcp-client', version: '1' }, capabilities: {}, protocolVersion: '2025-06-18' } } as JSONRPCMessage;
    transport.onmessage!(init);
    transport.onmessage!({ jsonrpc: '2.0', method: 'notifications/initialized' } as JSONRPCMessage);
    expect(seen).toEqual(['hello', 'sdk', 'sdk']);
    expect(hello).toEqual({ name: 'codex-mcp-client', version: '1' });
    expect(delivered).toHaveLength(2);
  });

  test('a throwing hook never blocks the handshake', async () => {
    const transport: Transport = { async start() {}, async send() {}, async close() {} };
    let got = 0;
    onClientHello(transport, () => {
      throw new Error('boom');
    });
    transport.onmessage = () => void got++;
    await transport.start();
    transport.onmessage!({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} } as JSONRPCMessage);
    expect(got).toBe(1);
  });
});
