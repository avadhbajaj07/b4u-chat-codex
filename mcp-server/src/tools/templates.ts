import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { WacrmClient } from '../client.ts';
import { errorResult, handle, jsonResult } from './shared.ts';

export function registerTemplateTools(server: McpServer, client: WacrmClient, enableWrites: boolean): void {
  server.registerTool(
    'list_templates',
    {
      title: 'List WhatsApp templates',
      description: 'List up to 100 templates for this workspace. Filter by exact name or find templates with APPROVED status before sending.',
      inputSchema: { name: z.string().optional(), status: z.string().optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    },
    handle(async (query) => jsonResult(await client.listTemplates(query))),
  );

  if (!enableWrites) return;

  server.registerTool(
    'create_template',
    {
      title: 'Create and submit WhatsApp template',
      description: 'Create a plain-text Utility or Marketing template and submit it to Meta for approval. Show the proposed name, language, category, and body to the user before submitting.',
      inputSchema: {
        name: z.string().regex(/^[a-z0-9_]{1,512}$/),
        category: z.enum(['Marketing', 'Utility']),
        language: z.string().min(1),
        body_text: z.string().min(1).max(1024),
        footer_text: z.string().max(60).optional(),
        body_examples: z.array(z.string()).optional().describe('One example for each numbered body variable, in order.'),
        confirm: z.boolean().describe('Set true only after the user approves submission.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    handle(async ({ confirm, ...body }) => {
      if (!confirm) return errorResult('Confirm the template with the user before submitting it to Meta.');
      return jsonResult(await client.createTemplate(body));
    }),
  );
}
