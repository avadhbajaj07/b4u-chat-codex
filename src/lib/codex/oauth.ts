import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { checkRateLimit } from '@/lib/rate-limit'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import type { ApiScope } from '@/lib/api-keys/scopes'
import { storedScopes } from '@/lib/codex/permissions'

export const origin = 'https://b4u.chat'
export const resource = origin + '/api/codex/mcp'
export const scope = 'whatsapp'
// The OpenAI review portal includes relay metadata in state. Bound its JSON
// size so the signed consent request still fits in the login redirect.
const maxStateJsonBytes = 1536
export const resourceMetadata = origin + '/.well-known/oauth-protected-resource'
const clock = () => Math.floor(Date.now() / 1000)
const timestamp = (seconds: number) => new Date((clock() + seconds) * 1000).toISOString()

export const protectedMetadata = {
  resource,
  authorization_servers: [origin],
  scopes_supported: [scope],
  bearer_methods_supported: ['header'],
}

export function oauthError(error: string, status = 400) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function limit(request: Request, action: string) {
  const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown'
  return checkRateLimit(`codex:${action}:${address.trim()}`, { limit: 60, windowMs: 60_000 }).success
}

function sign(encoded: string, purpose: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!secret) throw new Error('Server authentication key is unavailable.')
  return createHmac('sha256', secret).update(purpose + '.' + encoded).digest('base64url')
}

function encode(data: unknown, purpose: string) {
  const encoded = Buffer.from(JSON.stringify(data)).toString('base64url')
  return encoded + '.' + sign(encoded, purpose)
}

function decode<T>(value: string, purpose: string): T | null {
  const [encoded, signature, extra] = value.split('.')
  if (!encoded || !signature || extra !== undefined || value.length > 6000) return null
  const expected = Buffer.from(sign(encoded, purpose))
  const actual = Buffer.from(signature)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null
  try { return JSON.parse(Buffer.from(encoded, 'base64url').toString()) as T } catch { return null }
}

export function allowedRedirect(value: string) {
  try {
    const url = new URL(value)
    if (url.username || url.password || url.search || url.hash || url.href !== value) return false
    if (url.protocol === 'http:') {
      return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
        Boolean(url.port) && url.pathname === '/callback'
    }
    return url.origin === 'https://chatgpt.com' &&
      /^\/connector\/oauth(?:\/[A-Za-z0-9_-]+)?$/.test(url.pathname)
  } catch {
    return false
  }
}

export function registerClient(redirectUris: string[]) {
  return encode(redirectUris, 'codex-client')
}

export function validClient(clientId: string, uri?: string) {
  const registered = decode<string[]>(clientId, 'codex-client')
  return Array.isArray(registered) && registered.length > 0 &&
    (uri === undefined || registered.includes(uri))
}

type Intent = {
  id: string
  client: string
  redirect: string
  state: string
  challenge: string
  expires: number
}

export function authorizationIntent(params: URLSearchParams) {
  const client = params.get('client_id') ?? ''
  const redirect = params.get('redirect_uri') ?? ''
  const state = params.get('state') ?? ''
  const challenge = params.get('code_challenge') ?? ''
  const requestedResource = params.get('resource')
  const requestedScope = params.get('scope')
  if (!allowedRedirect(redirect) || !validClient(client, redirect) || !state ||
      Buffer.byteLength(JSON.stringify(state)) > maxStateJsonBytes ||
      params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256' ||
      !/^[A-Za-z0-9_-]{43}$/.test(challenge) ||
      (requestedResource !== null && requestedResource !== resource) ||
      (requestedScope && requestedScope !== scope)) return null
  return encode({ id: randomUUID(), client, redirect, state, challenge, expires: clock() + 600 }, 'codex-consent')
}

export function readIntent(value: string) {
  const intent = decode<Intent>(value, 'codex-consent')
  return intent && intent.expires > clock() ? intent : null
}

const hash = (value: string) => createHash('sha256').update(value).digest('base64url')
const opaque = () => randomBytes(32).toString('base64url')
const credential = (value: string | null) => !!value && /^[A-Za-z0-9_-]{43}$/.test(value)

export function approvalRedirect(intent: Intent, result: { code: string } | { error: string }) {
  const redirect = new URL(intent.redirect)
  for (const [name, value] of Object.entries({ ...result, state: intent.state, iss: origin })) {
    redirect.searchParams.set(name, value)
  }
  return Response.redirect(redirect, 303)
}

export async function approve(intent: Intent, accountId: string, userId: string, scopes: ApiScope[]) {
  const db = supabaseAdmin()
  const code = opaque()
  const { error } = await db.from('codex_connections').insert({
    id: intent.id, account_id: accountId, user_id: userId, client_id: intent.client, scopes,
    redirect_uri: intent.redirect, code_hash: hash(code), code_challenge: intent.challenge,
    code_expires_at: timestamp(120), expires_at: timestamp(60 * 60 * 24 * 90),
  })
  if (error) return null
  void db.from('codex_connections').delete().eq('user_id', userId)
    .lt('expires_at', timestamp(0)).then(() => {})
  return code
}

export async function exchange(params: URLSearchParams) {
  const grant = params.get('grant_type')
  const client = params.get('client_id') ?? ''
  const requestedResource = params.get('resource')
  if (requestedResource !== null && requestedResource !== resource) return oauthError('invalid_target')
  if (grant !== 'authorization_code' && grant !== 'refresh_token') return oauthError('unsupported_grant_type')
  if (!validClient(client)) return oauthError('invalid_client', 401)
  const code = params.get('code')
  const refresh = params.get('refresh_token')
  const db = supabaseAdmin()
  const access = opaque()
  const nextRefresh = opaque()
  // The filtered update consumes the old code or refresh token atomically.
  let query = db.from('codex_connections').update({
    code_hash: null, code_challenge: null, access_hash: hash(access),
    access_expires_at: timestamp(3600), refresh_hash: hash(nextRefresh),
  }).eq('client_id', client).gt('expires_at', timestamp(0))
  if (grant === 'authorization_code') {
    const verifier = params.get('code_verifier') ?? ''
    const redirect = params.get('redirect_uri') ?? ''
    if (!code || !credential(code) || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ||
        !validClient(client, redirect)) return oauthError('invalid_grant')
    query = query.eq('code_hash', hash(code)).eq('code_challenge', hash(verifier))
      .eq('redirect_uri', redirect).gt('code_expires_at', timestamp(0))
  } else {
    if (!refresh || !credential(refresh)) return oauthError('invalid_grant')
    query = query.eq('refresh_hash', hash(refresh))
  }
  const { data, error } = await query.select('id, user_id, account_id').maybeSingle()
  if (error) return oauthError('server_error', 500)
  if (!data || !await isAdmin(data.user_id, data.account_id)) return oauthError('invalid_grant')
  return Response.json({
    access_token: access, refresh_token: nextRefresh, token_type: 'Bearer', expires_in: 3600, scope,
  }, { headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' } })
}

async function isAdmin(userId: string, accountId: string) {
  const { data } = await supabaseAdmin().from('profiles').select('account_role')
    .eq('user_id', userId).eq('account_id', accountId).maybeSingle()
  return data?.account_role === 'owner' || data?.account_role === 'admin'
}

export async function authenticate(value: string | undefined) {
  if (!value || !credential(value)) return null
  const db = supabaseAdmin()
  const { data } = await db.from('codex_connections').select('id, account_id, user_id, scopes')
    .eq('access_hash', hash(value)).gt('access_expires_at', timestamp(0))
    .gt('expires_at', timestamp(0)).maybeSingle()
  if (!data) return null
  const scopes = storedScopes(data.scopes)
  return scopes && await isAdmin(data.user_id, data.account_id) ? { ...data, scopes } : null
}

export async function revokeClientToken(client: string, token: string) {
  if (!validClient(client) || !credential(token)) return
  const hashed = hash(token)
  await supabaseAdmin().from('codex_connections').delete()
    .eq('client_id', client).or(`access_hash.eq.${hashed},refresh_hash.eq.${hashed}`)
}
