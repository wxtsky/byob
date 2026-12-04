import type { SessionInfo } from '@byob/shared';

/** What a handler knows about a call besides its parameters. */
export interface CallContext {
  /** The agent session that sent it (names its tab group); absent from older MCP servers. */
  session?: SessionInfo;
}
