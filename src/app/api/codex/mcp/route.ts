import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { WacrmClient } from '../../../../../mcp-server/src/client'
import { registerTools } from '../../../../../mcp-server/src/tools/index'
import { authenticate, origin, oauthError, resourceMetadata, scope } from '@/lib/codex/oauth'
import { codexRestTransport } from '@/lib/codex/rest-transport'
import { supabaseAdmin } from '@/lib/flows/admin-client'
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
  await server.connect(transport)
  try {
    return await transport.handleRequest(request)
  } finally {
    await server.close()
  }
}

export { handle as POST, handle as GET, handle as DELETE }
