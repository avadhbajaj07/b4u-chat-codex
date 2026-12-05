import { requireApiKey } from '@/lib/auth/api-context'
import { badRequest, fail, forbidden, ok, toApiErrorResponse } from '@/lib/api/v1/respond'
import { submitAccountTemplate } from '@/lib/whatsapp/submit-account-template'
import type { TemplatePayload } from '@/lib/whatsapp/template-validators'

export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await requireApiKey(request, 'templates:read')
    const { searchParams } = new URL(request.url)
    const name = searchParams.get('name')?.trim()
    const status = searchParams.get('status')?.trim().toUpperCase()
    let query = supabase.from('message_templates')
      .select('id,name,category,language,body_text,status,created_at')
      .eq('account_id', accountId)
    if (name) query = query.eq('name', name)
    if (status) query = query.eq('status', status)
    const { data, error } = await query.order('created_at', { ascending: false }).limit(100)
    if (error) throw error
    return ok(data ?? [])
  } catch (error) {
    return toApiErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, createdBy } = await requireApiKey(request, 'templates:write')
    if (!createdBy) throw forbidden('Create a new API key with a current workspace administrator.')
    const input = await request.json().catch(() => null)
    if (!input || typeof input.name !== 'string' || typeof input.language !== 'string' ||
        typeof input.body_text !== 'string' || !['Marketing', 'Utility'].includes(input.category) ||
        (input.footer_text !== undefined && typeof input.footer_text !== 'string') ||
        ('body_examples' in input && (!Array.isArray(input.body_examples) ||
          !input.body_examples.every((example: unknown) => typeof example === 'string')))) {
      throw badRequest('Provide name, language, body_text and a Marketing or Utility category. Optional body_examples must be strings.')
    }
    // The public endpoint accepts text templates only. Media uploads stay
    // in the dashboard's existing authenticated submission flow.
    const { name, category, language, body_text, footer_text, body_examples } = input
    const payload: TemplatePayload = { name, category, language, body_text, footer_text }
    if (body_examples) payload.sample_values = { body: body_examples }
    const response = await submitAccountTemplate(supabase, accountId, createdBy, payload, { createOnly: true })
    const result = await response.json()
    if (response.status === 500) {
      return fail(
        'template_save_failed',
        'Meta accepted the template, but it could not be saved locally. Run Sync from Meta in Templates to recover it.',
        500,
      )
    }
    if (!response.ok) return fail('template_submission_failed', result.error, response.status)
    return ok({ template: result.template, dry_run: result.dry_run }, 201)
  } catch (error) {
    return toApiErrorResponse(error)
  }
}
