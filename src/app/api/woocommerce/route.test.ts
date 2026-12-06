import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './route'

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  send: vi.fn(),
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
