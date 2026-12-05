// ============================================================
// Tool registration — decides which tools exist for this process
// based on the write guards. Reads are always on; writes and
// broadcasts are opt-in (see config.ts).
// ============================================================

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { WacrmClient } from '../client.ts';
import type { Config } from '../config.ts';
import { registerReadTools } from './read.ts';
import { registerWriteTools } from './write.ts';
import { registerTemplateTools } from './templates.ts';
import { registerBroadcastTools } from './broadcast.ts';

export function registerTools(server: McpServer, client: WacrmClient, config: Config): string[] {
  const enabled: string[] = ['read'];
  registerReadTools(server, client);
  registerTemplateTools(server, client, config.enableTemplateWrites ?? config.enableWrites);

  const messages = config.enableMessages ?? config.enableWrites;
  const contacts = config.enableContactWrites ?? config.enableWrites;
  if (messages || contacts) {
    registerWriteTools(server, client, { messages, contacts });
    enabled.push('write');
  }

  if (config.enableBroadcasts) {
    registerBroadcastTools(server, client);
    enabled.push('broadcast');
  }

  return enabled;
}
