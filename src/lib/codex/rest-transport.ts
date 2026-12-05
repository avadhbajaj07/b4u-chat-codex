import { bindCodexApiRequest, type ApiKeyContext } from '@/lib/auth/api-context'
import { GET as me } from '@/app/api/v1/me/route'
import { GET as conversations } from '@/app/api/v1/conversations/route'
import { GET as conversation } from '@/app/api/v1/conversations/[id]/route'
import { GET as messages } from '@/app/api/v1/conversations/[id]/messages/route'
import { POST as send } from '@/app/api/v1/messages/route'
import { GET as contacts, POST as createContact } from '@/app/api/v1/contacts/route'
import { GET as contact, PATCH as updateContact } from '@/app/api/v1/contacts/[id]/route'
import { GET as templates, POST as createTemplate } from '@/app/api/v1/templates/route'
import { POST as sendBroadcast } from '@/app/api/v1/broadcasts/route'
import { GET as broadcast } from '@/app/api/v1/broadcasts/[id]/route'
import { protectCodexResponse } from '@/lib/codex/redact'
import { origin } from '@/lib/codex/oauth'

type DynamicHandler = (request: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>
const staticRoutes: Record<string, (request: Request) => Promise<Response>> = {
  'GET /api/v1/me': me,
  'GET /api/v1/conversations': conversations,
  'POST /api/v1/messages': send,
  'GET /api/v1/contacts': contacts,
  'POST /api/v1/contacts': createContact,
  'GET /api/v1/templates': templates,
  'POST /api/v1/templates': createTemplate,
  'POST /api/v1/broadcasts': sendBroadcast,
}

const dynamicRoutes: Array<[string, RegExp, DynamicHandler]> = [
  ['GET', /^\/api\/v1\/conversations\/([^/]+)$/, conversation],
  ['GET', /^\/api\/v1\/conversations\/([^/]+)\/messages$/, messages],
  ['GET', /^\/api\/v1\/contacts\/([^/]+)$/, contact],
  ['PATCH', /^\/api\/v1\/contacts\/([^/]+)$/, updateContact],
  ['GET', /^\/api\/v1\/broadcasts\/([^/]+)$/, broadcast],
]

// Reuse the scoped REST operations without sending the OAuth token to an API
// that accepts workspace keys. The route and tenant context stay in-process.
export function codexRestTransport(context: Omit<ApiKeyContext, 'authType'>): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.origin !== origin) return Response.json({}, { status: 404 })
    bindCodexApiRequest(request, context)
    const handler = staticRoutes[request.method + ' ' + url.pathname]
    if (handler) return protectCodexResponse(await handler(request))
    for (const [method, pattern, run] of dynamicRoutes) {
      if (request.method !== method) continue
      const match = pattern.exec(url.pathname)
      if (match) return protectCodexResponse(await run(request, { params: Promise.resolve({ id: decodeURIComponent(match[1]) }) }))
    }
    return Response.json({ error: { code: 'not_found', message: 'Unsupported Codex operation' } }, { status: 404 })
  }
}
