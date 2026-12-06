import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getCurrentAccount, UnauthorizedError } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { wordpressReport } from '@/lib/woocommerce/cloud'
import { presets } from '@/lib/woocommerce/events'
import { ConnectionActions } from './connection-actions'

export const metadata = { title: 'WooCommerce', robots: { index: false, follow: false }, referrer: 'same-origin' as const }

export default async function WooCommerceConnections({ searchParams }: {
  searchParams: Promise<{ pair?: string }>
}) {
  const pair = z.uuid().safeParse((await searchParams).pair)
  const ctx = await getCurrentAccount().catch(error => {
    if (!(error instanceof UnauthorizedError)) throw error
    const next = '/connect/woocommerce' + (pair.success ? '?pair=' + pair.data : '')
    redirect('/login?next=' + encodeURIComponent(next))
  })
  if (!['owner', 'admin'].includes(ctx.role)) return <p className="p-8">A workspace administrator can connect WooCommerce.</p>

  const db = supabaseAdmin()
  const [pending, stores, whatsapp, templates] = await Promise.all([
    pair.success ? db.from('woocommerce_connections').select('id,site').eq('id', pair.data)
      .is('account_id', null).is('revoked_at', null).gt('expires_at', new Date().toISOString()).maybeSingle() : null,
    db.from('woocommerce_connections').select('id,site,enabled').eq('account_id', ctx.accountId).is('revoked_at', null).order('created_at'),
    db.from('whatsapp_config').select('phone_number_id').eq('account_id', ctx.accountId).limit(1),
    db.from('message_templates').select('name,category,status').eq('account_id', ctx.accountId)
      .eq('language', 'en_US').in('name', Object.values(presets).map(preset => preset.name)),
  ])
  if (pending?.error || stores.error || whatsapp.error || templates.error) {
    return <p className="p-8">WooCommerce setup is temporarily unavailable.</p>
  }
  const ready = Object.values(presets).filter(preset => templates.data.some(template =>
    template.name === preset.name && template.category === preset.category && template.status === 'APPROVED',
  )).map(preset => preset.name)
  const report = await wordpressReport(db, ctx.accountId).catch(() => null)
  const events = stores.data.length ? await db.from('woocommerce_events').select('event_type,status,delivery_status,created_at')
    .in('connection_id', stores.data.map(store => store.id)).order('created_at', { ascending: false }).limit(20) : null

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
      <h1 className="text-2xl font-semibold">WooCommerce</h1>
      <p className="text-sm text-muted-foreground">Workspace <strong className="text-foreground">{ctx.account.name}</strong></p>
      {pending?.data && (
        <section className="rounded-xl border p-4">
          <h2 className="font-semibold">Connect {pending.data.site}</h2>
          <p className="mt-1 text-sm">Approve this store, then return to WordPress. The connection starts in test mode.</p>
          <ConnectionActions id={pending.data.id} pending />
        </section>
      )}
      {pair.success && !pending?.data && <p>Start a new connection from WooCommerce if this request has expired.</p>}
      <section className="space-y-3">
        <h2 className="font-semibold">Stores</h2>
        {!stores.data.length && !pending?.data && <p className="text-sm">Click Connect b4u.chat in WooCommerce to link your store.</p>}
        {stores.data.map(store => (
          <article key={store.id} className="rounded-xl border p-4">
            <h3 className="font-medium">{store.site}</h3>
            <p className="mt-1 text-sm">{store.enabled ? 'Live sending' : 'Test mode · no messages sent'}</p>
            <ConnectionActions id={store.id} enabled={store.enabled} canSend={!!whatsapp.data.length && !!ready.length}
              offerTemplates={!!whatsapp.data.length && templates.data.length < Object.keys(presets).length} />
          </article>
        ))}
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Messaging readiness</h2>
        <p className="text-sm">{whatsapp.data.length ? 'WhatsApp number connected' : 'Connect a WhatsApp number to enable sending.'}</p>
        {Object.values(presets).map(preset => (
          <p key={preset.name} className="text-sm">{preset.name} · {ready.includes(preset.name) ? 'Approved' : (templates.data.find(template => template.name === preset.name)?.status ?? 'Needs a template')}</p>
        ))}
      </section>
      {report && (
        <section className="space-y-3">
          <h2 className="font-semibold">Last 30 days</h2>
          <div className="rounded-xl border p-4">
            <h3 className="font-medium">Gross revenue from paid recovered checkouts</h3>
            {report.paid_recovery_last_30_days.length ? report.paid_recovery_last_30_days.map(row => (
              <p className="mt-1 text-sm" key={row.currency}>{row.currency} {row.gross_total} · {row.orders} orders</p>
            )) : <p className="mt-1 text-sm">No paid recovered orders yet.</p>}
          </div>
          <div className="rounded-xl border p-4">
            <h3 className="font-medium">Message activity</h3>
            {report.events_last_30_days.map(row => (
              <p className="mt-1 text-sm" key={row.event_type + ':' + row.status}>
                {row.event_type.replaceAll('_', ' ')} · {row.status} · {row.count}
              </p>
            ))}
          </div>
        </section>
      )}
      {events && (
        <section className="space-y-2">
          <h2 className="font-semibold">Recent events</h2>
          {events.error ? <p>Events are temporarily unavailable.</p> : events.data.map((event, index) => (
            <p key={index} className="text-sm">{event.event_type.replaceAll('_', ' ')} · {event.delivery_status ?? event.status} · {new Date(event.created_at).toISOString()}</p>
          ))}
        </section>
      )}
    </main>
  )
}
