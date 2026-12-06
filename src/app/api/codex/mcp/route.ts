import { z } from 'zod'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { WacrmClient } from '../../../../../mcp-server/src/client'
import { registerTools } from '../../../../../mcp-server/src/tools/index'
import { authenticate, origin, oauthError, resourceMetadata, scope } from '@/lib/codex/oauth'
import { codexRestTransport } from '@/lib/codex/rest-transport'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { setWordPressAutomation, wordpressReport } from '@/lib/woocommerce/cloud'
import { command, getWordPressCommand, queueWordPressCommand } from '@/lib/woocommerce/commands'
import { automationTypes } from '@/lib/woocommerce/events'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const maxDuration = 60

async function handle(request: Request) {
  const requestOrigin = request.headers.get('origin')
  if (requestOrigin && requestOrigin !== origin && requestOrigin !== 'https://chatgpt.com') {
    return oauthError('access_denied', 403)
  }
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  const connection = await authenticate(token)
  if (!connection) {
    return new Response(null, { status: 401, headers: {
      'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadata}", scope="${scope}"`,
      'Cache-Control': 'no-store',
    } })
  }
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  if (!checkRateLimit('codex-access:' + connection.id, RATE_LIMITS.publicApi).success) {
    return oauthError('slow_down', 429)
  }

  const server = new McpServer({ name: 'b4u.chat', version: '0.3.0' })
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true })
  const client = new WacrmClient({ baseUrl: origin, apiKey: '' }, codexRestTransport({
    supabase: supabaseAdmin(), accountId: connection.account_id, keyId: connection.id,
    createdBy: connection.user_id, scopes: connection.scopes,
  }))
  registerTools(server, client, {
    baseUrl: origin,
    apiKey: '',
    enableWrites: false,
    enableMessages: connection.scopes.includes('messages:send'),
    enableContactWrites: connection.scopes.includes('contacts:write'),
    enableTemplateWrites: connection.scopes.includes('templates:write'),
    enableBroadcasts: connection.scopes.includes('broadcasts:send'),
  })
  if (connection.scopes.includes('wordpress:read')) {
    server.registerTool('get_wordpress_report', {
      title: 'WordPress automation report',
      description: 'Read this workspace’s connected site status, delivery counts and gross revenue attributed to paid recovered checkouts in the last 30 days.',
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    }, async () => {
      try {
        const report = await wordpressReport(supabaseAdmin(), connection.account_id)
        return { content: [{ type: 'text', text: JSON.stringify(report) }] }
      } catch {
        return { isError: true, content: [{ type: 'text', text: 'WordPress reports are temporarily unavailable.' }] }
      }
    })
  }
  if (connection.scopes.includes('wordpress:manage')) {
    server.registerTool('set_wordpress_automation', {
      title: 'Change a WordPress automation',
      description: 'Enable or pause a single automation on the specified authorized WordPress site. Obtain explicit approval from the user before enabling a rule that may send WhatsApp messages.',
      inputSchema: { site_id: z.uuid(), event: z.enum(automationTypes), enabled: z.boolean(), confirm: z.boolean() },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ site_id, event, enabled, confirm }) => {
      const reply = (message: string, isError = false) => ({
        isError,
        content: [{ type: 'text' as const, text: message }],
      })
      if (!confirm) return reply('Confirm the site and automation change before calling again.', true)
      try {
        const changed = await setWordPressAutomation(supabaseAdmin(), connection.account_id, site_id, event, enabled)
        return changed ? reply('WordPress automation updated.') : reply('The site is unavailable in the connected workspace.', true)
      } catch {
        return reply('Could not update the WordPress automation.', true)
      }
    })
  }
  const wordpressRead = connection.scopes.includes('wordpress:read')
  const wordpressManage = connection.scopes.includes('wordpress:manage')
  if (wordpressRead || wordpressManage) {
    server.registerTool('request_wordpress_store_operation', {
      title: 'Request a WooCommerce store operation',
      description: 'Queue a product or order list, draft product creation, or an absolute inventory update on a WordPress site that explicitly enabled remote management. User confirmation is required for writes. Call get_wordpress_store_operation later for the result.',
      inputSchema: { site_id: z.uuid(), request_id: z.uuid(), operation: command, confirm: z.boolean() },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ site_id, request_id, operation, confirm }) => {
      const reading = operation.operation === 'list_orders' || operation.operation === 'list_products'
      if ((reading && !wordpressRead) || (!reading && !(wordpressManage && confirm))) {
        return { isError: true, content: [{ type: 'text', text: 'This operation needs the matching WordPress permission and confirmation for writes.' }] }
      }
      try {
        const task = await queueWordPressCommand(supabaseAdmin(), connection.account_id, connection.user_id, site_id, request_id, operation)
        return task ? { content: [{ type: 'text', text: JSON.stringify(task) }] }
          : { isError: true, content: [{ type: 'text', text: 'Remote management is disabled for that site or the request ID already belongs to a different operation.' }] }
      } catch {
        return { isError: true, content: [{ type: 'text', text: 'The WordPress command queue is unavailable.' }] }
      }
    })
    server.registerTool('get_wordpress_store_operation', {
      title: 'Read a WooCommerce operation result',
      description: 'Check the status of a previously queued WordPress operation in this workspace.',
      inputSchema: { job_id: z.uuid() },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    }, async ({ job_id }) => {
      try {
        const task = await getWordPressCommand(supabaseAdmin(), connection.account_id, job_id)
        if (task && (task.operation === 'list_products' || task.operation === 'list_orders' ? wordpressRead : wordpressManage)) {
          return { content: [{ type: 'text', text: JSON.stringify(task) }] }
        }
      } catch {
        return { isError: true, content: [{ type: 'text', text: 'WordPress operation status is unavailable.' }] }
      }
      return { isError: true, content: [{ type: 'text', text: 'No accessible WordPress operation was found.' }] }
    })
  }
  await server.connect(transport)
  try {
    return await transport.handleRequest(request)
  } finally {
    await server.close()
  }
}

export { handle as POST, handle as GET, handle as DELETE }
