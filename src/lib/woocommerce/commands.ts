import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

const page = z.object({ page: z.number().int().min(1).max(999).default(1) })
export const command = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('list_products'), input: page }),
  z.object({ operation: z.literal('list_orders'), input: page }),
  z.object({
    operation: z.literal('create_product'),
    input: z.object({
      sku: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(160),
      price: z.string().regex(/^\d{1,10}(?:\.\d{1,4})?$/),
    }),
  }),
  z.object({
    operation: z.literal('set_inventory'),
    input: z.object({ product_id: z.number().int().positive(), expected_quantity: z.number().int(), quantity: z.number().int().min(0).max(1_000_000) }),
  }),
])

export async function queueWordPressCommand(
  db: SupabaseClient, workspaceId: string, userId: string, siteId: string,
  commandKey: string, payload: z.infer<typeof command>,
) {
  const site = await db.from('woocommerce_connections').select('id').eq('id', siteId)
    .eq('account_id', workspaceId).eq('remote_management', true).is('revoked_at', null).maybeSingle()
  if (site.error) throw site.error
  if (!site.data) return null
  const inserted = await db.from('woocommerce_commands').insert({
    connection_id: siteId, requested_by: userId, command_key: commandKey, ...payload,
  }).select('id,state').maybeSingle()
  if (inserted.error?.code !== '23505') {
    if (inserted.error) throw inserted.error
    return inserted.data
  }
  const prior = await db.from('woocommerce_commands').select('id,state,operation,input')
    .eq('connection_id', siteId).eq('command_key', commandKey).single()
  if (prior.error) throw prior.error
  const same = prior.data.operation === payload.operation && Object.entries(payload.input)
    .every(([key, value]) => prior.data.input[key] === value)
  return same ? { id: prior.data.id, state: prior.data.state } : null
}

export async function getWordPressCommand(db: SupabaseClient, workspaceId: string, id: string) {
  const result = await db.from('woocommerce_commands').select('id,state,operation,result,expires_at,store:woocommerce_connections!inner(account_id)')
    .eq('id', id).eq('store.account_id', workspaceId).is('store.revoked_at', null).maybeSingle()
  if (result.error) throw result.error
  if (!result.data) return null
  const { id: commandId, state, operation, result: output, expires_at } = result.data
  const expired = Date.parse(expires_at) < Date.now() && (state === 'queued' || state === 'processing')
  return { id: commandId, state: expired ? 'expired' : state, operation, result: output }
}
