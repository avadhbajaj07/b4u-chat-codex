import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  allowedRedirect, authorizationIntent, approvalRedirect, exchange, readIntent, registerClient, resource,
} from './oauth'
import { connectionLoginDestination } from './login-next'

const database = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/flows/admin-client', () => ({ supabaseAdmin: () => database }))

const redirect = 'http://localhost:50001/callback'
const pkce = 'v'.repeat(48)
const pkceHash = createHash('sha256').update(pkce).digest('base64url')
const code = 'b'.repeat(43)

beforeEach(() => vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-signing-key'))
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

describe('Codex browser sign-in', () => {
  it('limits client callbacks and rejects modified or mismatched requests', () => {
    const client = registerClient([redirect])
    for (const unsafe of [
      'https://example.com/callback',
      'http://localhost.example.com:50001/callback',
      'http://localhost:50001/callback?next=bad',
      'https://chatgpt.com/connector/oauth/test/extra',
    ]) expect(allowedRedirect(unsafe)).toBe(false)
    const params = new URLSearchParams({
      response_type: 'code', client_id: client, redirect_uri: redirect,
      state: 'client-state', code_challenge: pkceHash, code_challenge_method: 'S256',
      resource, scope: 'whatsapp',
    })
    const signed = authorizationIntent(params)
    expect(signed).toBeTruthy()
    const intent = readIntent(signed!)
    expect(readIntent(signed! + 'x')).toBeNull()
    expect(intent?.challenge).toBe(pkceHash)
    const callback = new URL(approvalRedirect(intent!, { code }).headers.get('location')!)
    expect(callback.origin + callback.pathname).toBe(redirect)
    expect(callback.searchParams.get('state')).toBe('client-state')
    params.set('redirect_uri', 'http://localhost:50002/callback')
    expect(authorizationIntent(params)).toBeNull()
  })

  it('preserves a long OpenAI review state through login and the callback', () => {
    const portalRedirect = 'https://chatgpt.com/connector/oauth/review-example'
    const state = 'openai_platform_oauth_relay__' + Buffer.from(JSON.stringify({
      target_uri: 'https://platform.openai.com/plugins/manage/' + 'a'.repeat(600),
    })).toString('base64')
    expect(state.length).toBeGreaterThan(512)

    const params = new URLSearchParams({
      response_type: 'code', client_id: registerClient([portalRedirect]), redirect_uri: portalRedirect,
      state, code_challenge: pkceHash, code_challenge_method: 'S256', scope: 'whatsapp',
    })
    const signed = authorizationIntent(params)
    expect(signed).toBeTruthy()
    const destination = '/connect/codex?request=' + signed
    expect(connectionLoginDestination(destination)).toBe(destination)

    const pending = readIntent(signed!)
    expect(pending?.state).toBe(state)
    const callback = new URL(approvalRedirect(pending!, { code }).headers.get('location')!)
    expect(callback.origin + callback.pathname).toBe(portalRedirect)
    expect(callback.searchParams.get('state')).toBe(state)

    params.set('state', 'a'.repeat(1537))
    expect(authorizationIntent(params)).toBeNull()
    params.set('state', '')
    expect(authorizationIntent(params)).toBeNull()
  })

  it('binds token exchange to code hash, verifier, redirect and client, then rotates credentials', async () => {
    const row = { id: 'grant', account_id: 'account-a', user_id: 'owner-a' }
    const grant = {
      update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      gt: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
    }
    const role = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { account_role: 'owner' } }),
    }
    database.from.mockImplementation(table => table === 'profiles' ? role : grant)
    const client = registerClient([redirect])
    const response = await exchange(new URLSearchParams({
      grant_type: 'authorization_code', client_id: client, code,
      redirect_uri: redirect, code_verifier: pkce, resource,
    }))
    expect(response.status).toBe(200)
    const tokens = await response.json()
    expect(tokens).toMatchObject({ token_type: 'Bearer', scope: 'whatsapp', expires_in: 3600 })
    expect(grant.eq).toHaveBeenCalledWith('client_id', client)
    expect(grant.eq).toHaveBeenCalledWith('code_hash', createHash('sha256').update(code).digest('base64url'))
    expect(grant.eq).toHaveBeenCalledWith('code_challenge', pkceHash)
    expect(grant.eq).toHaveBeenCalledWith('redirect_uri', redirect)
    expect(grant.update).toHaveBeenCalledWith(expect.objectContaining({
      code_hash: null, code_challenge: null,
      access_hash: createHash('sha256').update(tokens.access_token).digest('base64url'),
      refresh_hash: createHash('sha256').update(tokens.refresh_token).digest('base64url'),
    }))
    expect(role.eq).toHaveBeenCalledWith('account_id', 'account-a')
    expect(role.eq).toHaveBeenCalledWith('user_id', 'owner-a')

    role.maybeSingle.mockResolvedValue({ data: { account_role: 'agent' } })
    const refresh = await exchange(new URLSearchParams({
      grant_type: 'refresh_token', client_id: client, resource, refresh_token: tokens.refresh_token,
    }))
    expect(refresh.status).toBe(400)
    expect(await refresh.json()).toEqual({ error: 'invalid_grant' })
  })
})
