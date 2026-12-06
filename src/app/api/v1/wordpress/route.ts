import { z } from 'zod'
import { automationTypes } from '@/lib/woocommerce/events'
import { requireApiKey } from '@/lib/auth/api-context'
import { fail, ok, toApiErrorResponse } from '@/lib/api/v1/respond'
import { setWordPressAutomation, wordpressReport } from '@/lib/woocommerce/cloud'

export async function GET(request: Request) {
  try {
    const context = await requireApiKey(request, 'wordpress:read')
    return Response.json({ data: await wordpressReport(context.supabase, context.accountId) },
      { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return toApiErrorResponse(error)
  }
}

export async function PATCH(request: Request) {
  try {
    const context = await requireApiKey(request, 'wordpress:manage')
    const parsed = z.object({ site_id: z.uuid(), event: z.enum(automationTypes), enabled: z.boolean(), confirm: z.literal(true) })
      .safeParse(await request.json().catch(() => null))
    if (!parsed.success) return fail('invalid_request', 'Choose a site, event and explicitly confirmed action.', 400)
    const { site_id, event, enabled } = parsed.data
    const updated = await setWordPressAutomation(context.supabase, context.accountId, site_id, event, enabled)
    return updated ? ok({ updated: true }) : fail('not_found', 'Site unavailable in this workspace.', 404)
  } catch (error) {
    return toApiErrorResponse(error)
  }
}
