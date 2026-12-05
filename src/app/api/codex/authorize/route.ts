import { requireRole, UnauthorizedError, ForbiddenError } from '@/lib/auth/account'
import { approvedScopes } from '@/lib/codex/permissions'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { approvalRedirect, approve, authorizationIntent, limit, oauthError, origin, readIntent } from '@/lib/codex/oauth'

export function GET(request: Request) {
  if (!limit(request, 'authorize')) return oauthError('slow_down', 429)
  const intent = authorizationIntent(new URL(request.url).searchParams)
  if (!intent) return oauthError('invalid_request')
  const consent = new URL('/connect/codex', origin)
  consent.searchParams.set('request', intent)
  return Response.redirect(consent, 303)
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== origin) return oauthError('access_denied', 403)
  if (!limit(request, 'consent')) return oauthError('slow_down', 429)

  const form = new URLSearchParams(await request.text())
  const action = form.get('decision')
  try {
    const ctx = await requireRole('admin')
    if (action === 'disconnect') {
      const id = form.get('connection') ?? ''
      if (!/^[0-9a-f-]{36}$/.test(id)) return oauthError('invalid_request')
      const { error } = await supabaseAdmin().from('codex_connections').delete()
        .eq('id', id).eq('user_id', ctx.userId).eq('account_id', ctx.accountId)
      if (error) return oauthError('server_error', 500)
      return Response.redirect(origin + '/connect/codex', 303)
    }

    const intent = readIntent(form.get('request') ?? '')
    if (!intent) return oauthError('invalid_request')
    if (action === 'deny') return approvalRedirect(intent, { error: 'access_denied' })
    if (action !== 'allow' || form.get('workspace') !== ctx.accountId) return oauthError('access_denied', 403)

    const scopes = approvedScopes(form.getAll('permission'))
    if (!scopes) return oauthError('invalid_scope')
    const code = await approve(intent, ctx.accountId, ctx.userId, scopes)
    return code ? approvalRedirect(intent, { code }) : approvalRedirect(intent, { error: 'server_error' })
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return oauthError('access_denied', 403)
    }
    return oauthError('server_error', 500)
  }
}
