import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { MessageTemplate } from '@/types'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { checkRateLimit } from '@/lib/rate-limit'
import { decrypt } from '@/lib/whatsapp/encryption'
import { MetaApiError, sendTemplateMessage } from '@/lib/whatsapp/meta-api'
import { extractTemplatePlaceholders } from '@/lib/whatsapp/template-validators'
import { submitAccountTemplate } from '@/lib/whatsapp/submit-account-template'
import { isMessageTemplate } from '@/lib/whatsapp/template-row-guard'
import { automationSettings, presets, storeEvent, templateValues, website } from '@/lib/woocommerce/events'
import { currentSettings, recordRecovery, syncStoreContact } from '@/lib/woocommerce/cloud'

const start = z.object({ mode: z.literal('connect'), site: website, secret_hash: z.string().regex(/^[a-f0-9]{64}$/) })
const idSchema = z.uuid()
const storeAction = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('rotate'), id: idSchema, secret_hash: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.object({ mode: z.literal('disconnect'), id: idSchema }),
  z.object({ mode: z.literal('configure'), id: idSchema, settings: automationSettings }),
  z.object({ mode: z.literal('remote'), id: idSchema, allowed: z.boolean() }),
  z.object({ mode: z.literal('poll'), id: idSchema }),
  z.object({ mode: z.literal('command_result'), id: idSchema, command_id: idSchema, lease: idSchema,
    ok: z.boolean(), result: z.record(z.string(), z.unknown()) }),
])
const json = (value: Record<string, unknown>, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } })

const b4uOrigins = ['https://b4u.chat', 'https://www.b4u.chat']

function hasTrustedBrowserOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return false

  // Hostinger can give Next.js the internal upstream URL instead of the browser's public URL.
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  const publicOrigin = configured ? new URL(configured).origin : b4uOrigins[0]
  if (publicOrigin === origin || (b4uOrigins.includes(publicOrigin) && b4uOrigins.includes(origin))) {
    return true
  }
  if (configured || process.env.NODE_ENV === 'production') return false

  const local = new URL(request.url)
  return ['localhost', '127.0.0.1', '[::1]'].includes(local.hostname) && local.origin === origin
}

function storeSecret(request: Request) {
  const secret = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  return secret ? createHash('sha256').update(secret).digest('hex') : null
}

async function identify(request: Request, id: string) {
  const secret = storeSecret(request)
  if (!secret) return null
  const { data, error } = await supabaseAdmin().from('woocommerce_connections')
    .select('id,site,account_id,expires_at,enabled,settings,remote_management').eq('id', id).eq('secret_hash', secret).is('revoked_at', null).maybeSingle()
  if (error) throw error
  return data
}

export async function GET(request: Request) {
  const id = idSchema.safeParse(new URL(request.url).searchParams.get('id'))
  if (!id.success) return json({ error: 'invalid_connection' }, 400)
  try {
    const store = await identify(request, id.data)
    if (!store) return json({ error: 'invalid_connection' }, 401)
    if (store.account_id) {
      const db = supabaseAdmin()
      const [templates, number] = await Promise.all([
        db.from('message_templates').select('id,name,status,language,category,body_text').eq('account_id', store.account_id)
          .eq('status', 'APPROVED').order('name').limit(150),
        db.from('whatsapp_config').select('phone_number_id').eq('account_id', store.account_id).limit(1),
      ])
      if (templates.error || number.error) return json({ error: 'catalog_unavailable' }, 503)
      return json({
        state: 'connected',
        enabled: store.enabled,
        remote_management: store.remote_management,
        actions: {
          settings: currentSettings(store.settings),
          whatsapp_ready: !!number.data.length,
          presets: Object.fromEntries(Object.entries(presets).map(([key, value]) => [key, {
            name: value.name, category: value.category, values: value.values,
          }])),
          templates: templates.data.map(template => ({
            id: template.id, name: template.name, category: template.category, language: template.language,
            slots: extractTemplatePlaceholders(template.body_text).length,
          })),
        },
      })
    }
    return new Date(store.expires_at) > new Date() ? json({ state: 'pending' }) : json({ error: 'expired' }, 410)
  } catch {
    return json({ error: 'connection_unavailable' }, 503)
  }
}

export async function POST(request: Request) {
  const db = supabaseAdmin()
  try {
    const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown'
    if (Number(request.headers.get('content-length')) > 32_000) return json({ error: 'too_large' }, 413)
    const text = await request.text()
    if (text.length > 32_000) return json({ error: 'too_large' }, 413)
    const raw: unknown = await Promise.resolve().then(() => JSON.parse(text)).catch(() => null)
    const pair = start.safeParse(raw)
    if (pair.success) {
      if (!checkRateLimit('woo-pair:' + address, { limit: 12, windowMs: 60_000 }).success) return json({ error: 'slow_down' }, 429)
      const { data, error } = await db.from('woocommerce_connections')
        .insert({ site: pair.data.site, secret_hash: pair.data.secret_hash }).select('id').single()
      if (error) return json({ error: 'connection_unavailable' }, 503)
      return json({ id: data.id }, 201)
    }

    const change = storeAction.safeParse(raw)
    if (change.success) {
      const action = change.data
      const hash = storeSecret(request)
      if (!hash) return json({ error: 'connection_required' }, 401)
      if (!checkRateLimit('woo-settings:' + action.id, { limit: 10, windowMs: 60_000 }).success) {
        return json({ error: 'slow_down' }, 429)
      }
      if (action.mode === 'poll' || action.mode === 'command_result') {
        const site = await identify(request, action.id)
        if (!site?.account_id) return json({ error: 'connection_required' }, 401)
        if (action.mode === 'poll') {
          const pulled = await db.rpc('b4u_claim_wordpress_command', { site: action.id, credential_hash: hash })
          if (pulled.error) return json({ error: 'queue_unavailable' }, 503)
          const job = pulled.data[0]
          return json({ command: job ? { id: job.id, lease: job.lease, operation: job.operation, input: job.input } : null })
        }
        const saved = await db.from('woocommerce_commands').update({
          state: action.ok ? 'done' : 'failed', result: action.result, lease: null,
        }).eq('connection_id', action.id).eq('id', action.command_id).eq('state', 'processing')
          .eq('lease', action.lease).select('id').maybeSingle()
        if (saved.error) return json({ error: 'queue_unavailable' }, 503)
        return json({ recorded: Boolean(saved.data) })
      }
      const update = action.mode === 'rotate' ? { secret_hash: action.secret_hash }
        : action.mode === 'configure' ? { settings: action.settings }
        : action.mode === 'remote' ? { remote_management: action.allowed }
        : { enabled: false, remote_management: false, revoked_at: new Date().toISOString() }
      const result = await db.from('woocommerce_connections').update(update)
        .eq('id', action.id).eq('secret_hash', hash).is('revoked_at', null)
        .not('account_id', 'is', null).select('id').maybeSingle()
      if (result.error) return json({ error: 'update_unavailable' }, 503)
      return result.data ? json({ ok: true }) : json({ error: 'connection_required' }, 401)
    }

    const parsed = storeEvent.safeParse(raw)
    if (!parsed.success) return json({ error: 'invalid_event' }, 400)
    const event = parsed.data
    const store = await identify(request, event.id)
    if (!store?.account_id) return json({ error: 'connection_required' }, 401)
    if (!checkRateLimit('woo-event:' + store.id, { limit: 180, windowMs: 60_000 }).success) return json({ error: 'slow_down' }, 429)
    if (event.type === 'checkout_recovered') {
      if (event.preview) return json({ status: 'preview' })
      const counted = await recordRecovery(db, store.id, event)
      return json({ status: counted ? 'recorded' : 'disabled' })
    }
    const rule = currentSettings(store.settings)[event.type]
    const preview = event.preview || !store.enabled
    if (!preview && !rule?.enabled && event.type !== 'test_message') return json({ status: 'disabled' })
    const values = templateValues(event, store.site, rule?.variables)
    if (!values) return json({ error: 'missing_or_invalid_template_details' }, 400)
    const preset = presets[event.type]

    let send: { token: string; phoneId: string; to: string; template: MessageTemplate } | undefined
    if (!preview) {
      const catalog = db.from('message_templates').select('*').eq('account_id', store.account_id)
        .eq('status', 'APPROVED')
      const templateQuery = rule?.template_id
        ? catalog.eq('id', rule.template_id)
        : catalog.eq('name', preset.name).eq('language', 'en_US')
      const [wa, row, exclusions, optedOut] = await Promise.all([
        db.from('whatsapp_config').select('phone_number_id,access_token').eq('account_id', store.account_id).limit(1).maybeSingle(),
        templateQuery.limit(1).maybeSingle(),
        db.from('broadcast_exclusions').select('id').eq('account_id', store.account_id)
          .eq('phone_normalized', event.phone.slice(1)).limit(1),
        db.from('woocommerce_opt_outs').select('phone').eq('account_id', store.account_id)
          .eq('phone', event.phone.slice(1)).maybeSingle(),
      ])
      if (wa.error || row.error || exclusions.error || optedOut.error) return json({ error: 'store_data_unavailable' }, 503)
      if (optedOut.data || exclusions.data?.length) return json({ status: 'opted_out' })
      if (!wa.data || !isMessageTemplate(row.data)) return json({ error: 'approved_template_or_whatsapp_required', template: preset.name }, 409)
      const slots = extractTemplatePlaceholders(row.data.body_text)
      const numberedSlots = values.map((_, index) => String(index + 1))
      if (row.data.category !== preset.category || slots.length !== values.length ||
        !numberedSlots.every(slot => slots.includes(slot))) {
        return json({ error: 'incompatible_template', template: preset.name }, 409)
      }
      send = { token: decrypt(wa.data.access_token), phoneId: wa.data.phone_number_id, to: event.phone.slice(1), template: row.data }
      if (event.type === 'form_submitted' || event.type === 'order_placed') {
        await syncStoreContact(db, store.account_id, event.phone, event.name)
      }
    }
    // Use separate keys so previewing an order never consumes its real send.
    const key = (preview ? 'preview:' : 'live:') + event.type + ':' + event.key
    const { error: claim } = await db.from('woocommerce_events').insert({
      connection_id: store.id, event_key: key, event_type: event.type, status: preview ? 'preview' : 'processing',
      ...(event.cart_id ? { cart_id: event.cart_id } : {}),
      ...(send ? { phone_number_id: send.phoneId } : {}),
    })
    const claimed = db.from('woocommerce_events')
    if (claim?.code === '23505') {
      const existing = await claimed.select('status').eq('connection_id', store.id).eq('event_key', key).single()
      if (existing.error) return json({ error: 'event_unavailable' }, 503)
      if (existing.data.status !== 'retryable') return json({ status: existing.data.status, duplicate: true })
      const reclaimed = await db.from('woocommerce_events').update({ status: 'processing' })
        .eq('connection_id', store.id).eq('event_key', key).eq('status', 'retryable').select('event_key').maybeSingle()
      if (reclaimed.error) return json({ error: 'event_unavailable' }, 503)
      if (!reclaimed.data) return json({ status: 'processing' })
    } else if (claim) return json({ error: 'event_unavailable' }, 503)
    if (!send) return json({ status: 'preview' })
    try {
      const template = send.template
      const result = await sendTemplateMessage({
        phoneNumberId: send.phoneId, accessToken: send.token, to: send.to,
        templateName: template.name, language: template.language, template, params: values,
      })
      const saved = await claimed.update({ status: 'sent', message_id: result.messageId }).eq('connection_id', store.id).eq('event_key', key)
      return json({ status: saved.error ? 'processing' : 'sent' })
    } catch (error) {
      // Retry only when Meta explicitly refused due to throttling. A timeout
      // or ambiguous provider response may already have produced a message.
      const throttled = error instanceof MetaApiError && error.httpStatus === 429
      const permanent = error instanceof MetaApiError && error.httpStatus >= 400 && error.httpStatus < 500
      const status = throttled ? 'retryable' : permanent ? 'failed' : 'unknown'
      await db.from('woocommerce_events').update({ status }).eq('connection_id', store.id).eq('event_key', key)
      return json({ status }, throttled ? 429 : 502)
    }
  } catch {
    return json({ error: 'store_request_unavailable' }, 503)
  }
}

export async function PUT(request: Request) {
  try {
    if (!hasTrustedBrowserOrigin(request)) return json({ error: 'invalid_origin' }, 403)
    const ctx = await requireRole('admin')
    const parsed = z.object({ id: idSchema, action: z.enum(['approve', 'enable', 'pause', 'disconnect', 'templates']) })
      .safeParse(await request.json().catch(() => null))
    if (!parsed.success) return json({ error: 'invalid_action' }, 400)
    const { id, action } = parsed.data
    const db = supabaseAdmin()
    if (action === 'templates') {
      const store = await db.from('woocommerce_connections').select('id').eq('id', id)
        .eq('account_id', ctx.accountId).is('revoked_at', null).maybeSingle()
      if (store.error) return json({ error: 'connection_unavailable' }, 503)
      if (!store.data) return json({ error: 'connection_unavailable' }, 404)
      if (!checkRateLimit('woo-templates:' + ctx.accountId, { limit: 2, windowMs: 60_000 }).success) {
        return json({ error: 'slow_down' }, 429)
      }
      const failures: string[] = []
      for (const preset of Object.values(presets)) {
        const response = await submitAccountTemplate(ctx.supabase, ctx.accountId, ctx.userId, {
          name: preset.name,
          category: preset.category,
          language: 'en_US',
          body_text: preset.body,
          sample_values: { body: [...preset.samples] },
        }, { createOnly: true })
        if (!response.ok && response.status !== 409) failures.push(preset.name)
      }
      return json({ ok: !failures.length, failures }, failures.length ? 422 : 200)
    }
    const stores = db.from('woocommerce_connections')
    const result = action === 'approve'
      ? await stores.update({ account_id: ctx.accountId }).eq('id', id).is('account_id', null).is('revoked_at', null)
        .gt('expires_at', new Date().toISOString()).select('id').maybeSingle()
      : action === 'disconnect'
        ? await stores.update({ enabled: false, revoked_at: new Date().toISOString() }).eq('id', id).eq('account_id', ctx.accountId).select('id').maybeSingle()
        : await stores.update({ enabled: action === 'enable' }).eq('id', id).eq('account_id', ctx.accountId).is('revoked_at', null).select('id').maybeSingle()
    if (result.error) return json({ error: 'update_unavailable' }, 503)
    return result.data ? json({ ok: true }) : json({ error: 'connection_unavailable' }, 404)
  } catch (error) {
    return toErrorResponse(error)
  }
}
