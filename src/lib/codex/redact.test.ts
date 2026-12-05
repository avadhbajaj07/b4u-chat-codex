import { expect, it } from 'vitest'
import { protectCodexResponse, redactCodexContent } from './redact'

it('redacts known credentials in chat text and nested previews while preserving phone numbers', () => {
  const demoCredential = 'wacrm_live_' + 'DEMOONLY'.repeat(5)
  expect(redactCodexContent({
    data: [{ content_text: `Key: ${demoCredential}. OTP is 654321`, phone: '+15550102345' }],
    next_cursor: 'unsigned-pagination-cursor',
  })).toEqual({
    data: [{ content_text: 'Key: [credential redacted]. OTP is [code redacted]', phone: '+15550102345' }],
    next_cursor: 'unsigned-pagination-cursor',
  })
})

it('keeps status and rate limit headers without allowing cache storage', async () => {
  const response = await protectCodexResponse(Response.json({ error: 'Slow down' }, {
    status: 429, headers: { 'Retry-After': '5' },
  }))
  expect(response.status).toBe(429)
  expect(response.headers.get('retry-after')).toBe('5')
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ error: 'Slow down' })
})
