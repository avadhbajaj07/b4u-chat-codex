import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ForbiddenError } from '@/lib/auth/account'
import { POST, PUT } from './route'

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  requireRole: vi.fn(),
  send: vi.fn(),
}))

vi.mock('@/lib/auth/account', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/auth/account')>(),
  requireRole: mocks.requireRole,
}))
vi.mock('@/lib/flows/admin-client', () => ({ supabaseAdmin: () => ({ from: mocks.query }) }))
vi.mock('@/lib/whatsapp/meta-api', () => ({ sendTemplateMessage: mocks.send }))

const id = '6d2fa226-4e13-4ea0-ae13-241f5dbd2900'
const secret = 'a'.repeat(64)
const secretHash = createHash('sha256').update(secret).digest('hex')
const url = 'https://b4u.chat/api/woocommerce'
const event = {
  mode: 'event', id, key: '123', order: '123',
  type: 'order_placed', phone: '+12025550142', consent: true,
}

function submit(body: unknown, bearer: string | null) {
  return POST(new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(bearer ? { authorization: 'Bearer ' + bearer } : {}) },
    body: JSON.stringify(body),
  }))
}

describe('WooCommerce event endpoint', () => {
  beforeEach(() => vi.resetAllMocks())

  it('creates a test-mode pairing with a hashed secret', async () => {
    const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: { id } }) }) }))
    mocks.query.mockReturnValue({ insert })
    const response = await submit({ mode: 'connect', site: 'https://store.example/', secret_hash: secretHash }, null)

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ id })
    expect(insert).toHaveBeenCalledWith({ site: 'https://store.example/', secret_hash: secretHash })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('accepts a paired store event in test mode without looking up Meta credentials', async () => {
    const insert = vi.fn(async () => ({ error: null }))
    const lookup = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({ data: { id, account_id: 'workspace', site: 'https://store.example/', enabled: false } }),
    }
    mocks.query.mockImplementation((table: string) => table === 'woocommerce_connections' ? lookup : { insert })

    const response = await submit(event, secret)
    expect(await response.json()).toEqual({ status: 'preview' })
    expect(lookup.eq).toHaveBeenCalledWith('secret_hash', secretHash)
    expect(insert).toHaveBeenCalledWith({
      connection_id: id, event_key: 'preview:order_placed:123', event_type: 'order_placed', status: 'preview',
    })
    expect(mocks.query).not.toHaveBeenCalledWith('whatsapp_config')
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('rejects events from an unpaired caller', async () => {
    const response = await submit(event, null)
    expect(response.status).toBe(401)
    expect(mocks.query).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })
})

describe('WooCommerce workspace approval', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '')
  })
  afterEach(() => vi.unstubAllEnvs())

  function approve(origin?: string) {
    return PUT(new Request('http://127.0.0.1:3000/api/woocommerce', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        ...(origin ? { origin } : {}),
      },
      body: JSON.stringify({ id, action: 'approve' }),
    }))
  }

  it.each(['https://b4u.chat', 'https://www.b4u.chat', 'https://staging.example'])(
    'approves a store when the public site is %s and Next.js receives an internal URL',
    async origin => {
      if (origin === 'https://staging.example') vi.stubEnv('NEXT_PUBLIC_SITE_URL', origin + '/')
      mocks.requireRole.mockResolvedValue({ accountId: 'workspace' })
      const update = {
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        gt: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: async () => ({ data: { id } }),
      }
      mocks.query.mockReturnValue(update)

      const response = await approve(origin)
      expect(response.status).toBe(200)
      expect(mocks.requireRole).toHaveBeenCalledWith('admin')
      expect(update.update).toHaveBeenCalledWith({ account_id: 'workspace' })
      expect(update.is).toHaveBeenCalledWith('account_id', null)
      expect(update.gt).toHaveBeenCalledWith('expires_at', expect.any(String))
    },
  )

  it.each(['https://store.example', undefined])('rejects an untrusted or missing origin %s', async origin => {
    const response = await approve(origin)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'invalid_origin' })
    expect(mocks.requireRole).not.toHaveBeenCalled()
    expect(mocks.query).not.toHaveBeenCalled()
  })

  it('keeps the administrator permission check for a trusted origin', async () => {
    mocks.requireRole.mockRejectedValue(new ForbiddenError())
    const response = await approve('https://b4u.chat')
    expect(response.status).toBe(403)
    expect(mocks.query).not.toHaveBeenCalled()
  })
})
