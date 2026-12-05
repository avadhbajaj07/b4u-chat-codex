import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { B4uBrand } from '@/components/layout/b4u-brand'
import { getCurrentAccount, UnauthorizedError } from '@/lib/auth/account'
import { optionalPermissions } from '@/lib/codex/permissions'
import { readIntent } from '@/lib/codex/oauth'
import { supabaseAdmin } from '@/lib/flows/admin-client'

export const metadata = {
  title: 'Connect Codex to b4u.chat',
  // Preserve the Origin header on the same-site approval form while keeping
  // authorization state out of cross-origin referrers.
  referrer: 'same-origin' as const,
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

export default async function ConnectCodex({ searchParams }: {
  searchParams: Promise<{ request?: string }>
}) {
  const params = await searchParams
  const intent = typeof params.request === 'string' ? params.request : ''
  const pending = intent ? readIntent(intent) : null
  const ctx = await getCurrentAccount().catch(error => {
    if (error instanceof UnauthorizedError) {
      const returnPath = pending ? '/connect/codex?request=' + intent : '/connect/codex'
      redirect('/login?next=' + encodeURIComponent(returnPath))
    }
    throw error
  })

  const canConnect = ctx.role === 'owner' || ctx.role === 'admin'
  const { data: connections, error } = !intent && canConnect
    ? await supabaseAdmin().from('codex_connections')
        .select('id, created_at').eq('account_id', ctx.accountId).eq('user_id', ctx.userId)
        .gt('expires_at', new Date().toISOString()).not('access_hash', 'is', null)
        .order('created_at', { ascending: false })
    : { data: [], error: null }

  return (
    <main className="mx-auto max-w-lg px-5 py-14">
      <B4uBrand />
      <section className="mt-6 space-y-5 rounded-2xl border bg-card p-6">
        <h1 className="text-2xl font-semibold">Connect Codex to b4u.chat</h1>
        <p className="text-sm text-muted-foreground">Workspace <strong className="text-foreground">{ctx.account.name}</strong></p>
        {!canConnect ? (
          <p>An owner or admin can connect this workspace to Codex.</p>
        ) : pending ? (
          <>
            <p className="text-sm leading-6">Codex can read this workspace's conversations, contacts, and template status. Choose any additional permissions you want to approve.</p>
            <form action="/api/codex/authorize" method="post" className="space-y-5">
              <input type="hidden" name="request" value={intent} />
              <input type="hidden" name="workspace" value={ctx.accountId} />
              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm font-semibold">Optional permissions</legend>
                {optionalPermissions.map(permission => (
                  <label key={permission.scope} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="permission" value={permission.scope} className="size-4 accent-primary" />
                    {permission.label}
                  </label>
                ))}
              </fieldset>
              <div className="flex gap-3">
                <Button type="submit" name="decision" value="allow">Connect workspace</Button>
                <Button type="submit" name="decision" value="deny" variant="outline">Cancel</Button>
              </div>
            </form>
            <p className="text-sm text-muted-foreground">For another workspace, switch to that workspace in b4u.chat and start the connection again in Codex.</p>
          </>
        ) : intent ? (
          <p>This connection request expired. Start the connection again in Codex.</p>
        ) : (
          <>
            <p className="text-sm leading-6">Open the b4u.chat plugin in Codex and choose Connect. Then approve access here.</p>
            <h2 className="font-semibold">Your connections</h2>
            {error ? <p role="alert">Could not load connections. Reload to try again.</p> : null}
            {connections?.length ? (
              <ul className="divide-y">
                {connections.map(connection => (
                  <li key={connection.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                    <span>Connected {connection.created_at.slice(0, 10)}</span>
                    <form action="/api/codex/authorize" method="post">
                      <input type="hidden" name="connection" value={connection.id} />
                      <Button type="submit" name="decision" value="disconnect" variant="outline">Disconnect</Button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : !error ? <p className="text-sm text-muted-foreground">No Codex connections yet.</p> : null}
          </>
        )}
        <Link href="/integrations" className="text-sm text-primary underline">Back to integrations</Link>
      </section>
    </main>
  )
}
