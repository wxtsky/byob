import { afterEach, describe, expect, it } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { mcpAddArgs, removeFromMcpJson } from './mcp-clients.js';

const ours = { mcpServers: { byob: { command: '/usr/bin/node', args: ['/x/byob-mcp.mjs'] } } };
let dir = '';
const file = (): string => path.join(dir, 'mcp.json');
const read = (): unknown => JSON.parse(fs.readFileSync(file(), 'utf8'));

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function fresh(content?: string): void {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'byob-mcpjson-'));
  if (content !== undefined) fs.writeFileSync(file(), content);
}

describe('mcpAddArgs', () => {
  const mcp = { command: '/opt/node', args: ['/home/me/.byob/mcp/byob-mcp.mjs'] };

  it('registers with Codex for every project', () => {
    expect(mcpAddArgs('codex', mcp)).toEqual(['mcp', 'add', 'byob', '--', '/opt/node', '/home/me/.byob/mcp/byob-mcp.mjs']);
  });

  it("registers with Gemini at user scope, not the folder setup runs in", () => {
    expect(mcpAddArgs('gemini', mcp)).toEqual(['mcp', 'add', '--scope', 'user', 'byob', '/opt/node', '/home/me/.byob/mcp/byob-mcp.mjs']);
  });
});

describe('removeFromMcpJson', () => {
  it('removes only our entry', () => {
    fresh(JSON.stringify({ mcpServers: { other: { command: 'x' }, ...ours.mcpServers } }));
    expect(removeFromMcpJson(file())).toBe(true);
    expect(read()).toEqual({ mcpServers: { other: { command: 'x' } } });
  });

  it('is a no-op when there is nothing to remove or the file is unparseable', () => {
    fresh(JSON.stringify({ mcpServers: { other: { command: 'x' } } }));
    expect(removeFromMcpJson(file())).toBe(false);
    fs.writeFileSync(file(), '{ broken');
    expect(removeFromMcpJson(file())).toBe(false);
    expect(fs.readFileSync(file(), 'utf8')).toBe('{ broken');
  });
});
