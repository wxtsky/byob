import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { registerAllTools } from './tools/index.js';
import { configuredProfile } from './tools/profile.js';
import { pruneOutputs } from './files.js';
import { leanToolList } from './lean-schema.js';
import { onClientHello, refreshesToolList } from './client.js';
import { outputMode } from './mode.js';
import { noteClient, noteRoots } from './session.js';
import { INSTRUCTIONS } from './instructions.js';
import { VERSION } from '@byob/shared';

export { VERSION };

/** The byob MCP server, ready to connect to a transport (stdio, or in-memory in tests). */
export function buildServer(env: NodeJS.ProcessEnv = process.env): { server: McpServer; connect(transport: Transport): Promise<void> } {
  const server = new McpServer({ name: 'byob', version: VERSION }, { instructions: INSTRUCTIONS });
  const fixed = configuredProfile(env);
  const tools = registerAllTools(server, { profile: fixed ?? 'core', output: outputMode(env) });
  server.server.oninitialized = () => {
    if (server.server.getClientCapabilities()?.roots) noteRoots(() => server.server.listRoots());
  };
  return {
    server,
    // Who's asking names the session's tab group, and decides whether tools
    // may stay hidden until browser_enable_tools (client.ts).
    connect: (transport) =>
      server.connect(
        onClientHello(leanToolList(transport), ({ clientInfo }) => {
          noteClient(clientInfo);
          if (fixed === undefined && !refreshesToolList(clientInfo)) tools.showAll();
        }),
      ),
  };
}

export async function runMcpServer(): Promise<void> {
  pruneOutputs();
  await buildServer().connect(new StdioServerTransport());
  // IMPORTANT: log to stderr only — stdout is the MCP protocol channel.
  console.error(`[byob-mcp] v${VERSION} connected on stdio`);
}
