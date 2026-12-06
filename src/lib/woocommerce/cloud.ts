import type { SupabaseClient } from '@supabase/supabase-js'
import type { z } from 'zod'
import { findOrCreateContact, resolveAuditUserId } from '@/lib/api/v1/contacts'
import { type AutomationEvent, automationSettings, recoveredEvent } from './events'

export const baseAutomations = {
  order_placed: { enabled: true },
  payment_due: { enabled: true },
  order_shipped: { enabled: true },
  checkout_abandoned: { enabled: true },
}

export function currentSettings(settings: unknown) {
  const parsed = automationSettings.safeParse(settings)
  return { ...baseAutomations, ...(parsed.success ? parsed.data : {}) } as z.infer<typeof automationSettings>
}

export async function recordRecovery(
  db: SupabaseClient,
  connectionId: string,
  event: z.infer<typeof recoveredEvent>,
) {
  const sent = await db.from('woocommerce_events').select('event_key').eq('connection_id', connectionId)
    .eq('cart_id', event.cart_id).eq('event_type', 'checkout_abandoned').eq('status', 'sent')
    .or('delivery_status.is.null,delivery_status.in.(sent,delivered,read)').limit(1)
  if (sent.error) throw sent.error
  if (!sent.data.length) return false

  const result = await db.from('woocommerce_recovered_orders').insert({
    connection_id: connectionId, order_id: event.order, cart_id: event.cart_id,
    currency: event.currency, total: event.order_total,
  })
  if (result.error && result.error.code !== '23505') throw result.error
  return true
}

export async function recordDelivery(db: SupabaseClient, phoneId: string, messageId: string, status: string) {
  const previousStates: Record<string, string[]> = {
    sent: [],
    delivered: ['sent'],
    read: ['sent', 'delivered'],
    failed: ['sent'],
  }
  if (!Object.hasOwn(previousStates, status)) return
  const states = previousStates[status]
  const query = db.from('woocommerce_events').update({ delivery_status: status })
    .eq('phone_number_id', phoneId).eq('message_id', messageId)
  const { error } = states.length
    ? await query.or('delivery_status.is.null,delivery_status.in.(' + states.join(',') + ')')
    : await query.is('delivery_status', null)
  if (error) throw error
}

export async function syncStoreContact(db: SupabaseClient, account: string, phone: string, name?: string) {
  const auditId = await resolveAuditUserId(db, account)
  await findOrCreateContact(db, account, auditId, { phone, name })
}

export async function wordpressReport(db: SupabaseClient, accountId: string) {
  const { data, error } = await db.rpc('b4u_wordpress_report', { workspace: accountId })
  if (error) throw error
  return data as {
    sites: { id: string; site: string; live: boolean; automations: unknown }[]
    events_last_30_days: { event_type: string; status: string; count: number }[]
    paid_recovery_last_30_days: { currency: string; orders: number; gross_total: string }[]
  }
}

export async function setWordPressAutomation(
  db: SupabaseClient,
  accountId: string,
  siteId: string,
  event: AutomationEvent,
  enabled: boolean,
) {
  const { data, error } = await db.rpc('b4u_set_wordpress_automation', {
    workspace: accountId, site_id: siteId, event_name: event, enabled_value: enabled,
  })
  if (error) throw error
  return data === true
}
