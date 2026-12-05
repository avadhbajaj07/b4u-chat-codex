import { NextResponse } from 'next/server'
import { ForbiddenError, UnauthorizedError, requireRole, toErrorResponse } from '@/lib/auth/account'
import { submitAccountTemplate } from '@/lib/whatsapp/submit-account-template'
import type { TemplatePayload } from '@/lib/whatsapp/template-validators'

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')

    let payload: TemplatePayload
    try {
      payload = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
    }

    return await submitAccountTemplate(supabase, accountId, userId, payload)
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return toErrorResponse(error)
    }
    console.error('Error submitting template:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to submit template.' },
      { status: 500 },
    )
  }
}
