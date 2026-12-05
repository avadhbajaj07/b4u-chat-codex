import { beforeEach, describe, expect, it, vi } from 'vitest'
import { forbidden } from '@/lib/api/v1/respond'
import { GET, POST } from './route'

const mocks = vi.hoisted(() => ({
  requireApiKey: vi.fn(),
  submitAccountTemplate: vi.fn(),
}))

vi.mock('@/lib/auth/api-context', () => ({ requireApiKey: mocks.requireApiKey }))
vi.mock('@/lib/whatsapp/submit-account-template', () => ({
  submitAccountTemplate: mocks.submitAccountTemplate,
}))

const endpoint = 'https://example.test/api/v1/templates'
const template = {
  name: 'booking_reminder',
  category: 'Utility',
  language: 'en_US',
  body_text: 'Your appointment is on {{1}}. Reply if you need to reschedule.',
  body_examples: ['Monday'],
}

function postTemplate(input: unknown) {
  return new Request(endpoint, { method: 'POST', body: JSON.stringify(input) })
}

beforeEach(() => { vi.resetAllMocks() })

describe('WhatsApp templates API', () => {
  it('filters the list by the key workspace and requested status', async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [{ name: 'booking_reminder' }], error: null }),
    }
    const supabase = { from: vi.fn().mockReturnValue(query) }
    mocks.requireApiKey.mockResolvedValue({ supabase, accountId: 'workspace-a' })

    const request = new Request(endpoint + '?status=approved')
    const response = await GET(request)

    expect(mocks.requireApiKey).toHaveBeenCalledWith(request, 'templates:read')
    expect(supabase.from).toHaveBeenCalledWith('message_templates')
    expect(query.eq.mock.calls).toEqual([['account_id', 'workspace-a'], ['status', 'APPROVED']])
    expect(await response.json()).toEqual({ data: [{ name: 'booking_reminder' }] })
  })

  it('requires the write scope before submitting to Meta', async () => {
    mocks.requireApiKey.mockRejectedValue(forbidden('Missing scope'))
    const request = postTemplate(template)

    expect((await POST(request)).status).toBe(403)
    expect(mocks.requireApiKey).toHaveBeenCalledWith(request, 'templates:write')
    expect(mocks.submitAccountTemplate).not.toHaveBeenCalled()
  })

  it('uses the authenticated workspace and validates the accepted text input', async () => {
    const supabase = {}
    mocks.requireApiKey.mockResolvedValue({ supabase, accountId: 'workspace-a', createdBy: 'owner-a' })
    mocks.submitAccountTemplate.mockResolvedValue(Response.json({ template: { status: 'PENDING' }, dry_run: false }))

    const invalid = await POST(postTemplate({ ...template, body_examples: [17] }))
    expect(invalid.status).toBe(400)
    expect(mocks.submitAccountTemplate).not.toHaveBeenCalled()

    const response = await POST(postTemplate({ ...template, account_id: 'workspace-b' }))
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ data: { template: { status: 'PENDING' }, dry_run: false } })
    expect(mocks.submitAccountTemplate).toHaveBeenCalledWith(supabase, 'workspace-a', 'owner-a', {
      name: template.name,
      category: template.category,
      language: template.language,
      body_text: template.body_text,
      sample_values: { body: ['Monday'] },
    }, { createOnly: true })
  })
})
