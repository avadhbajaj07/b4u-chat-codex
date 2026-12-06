'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

function connectionError(status: number, code?: string) {
  if (code === 'invalid_origin') return 'Open the approval link again from WordPress on the B4U Cloud website.'
  if (status === 401) return 'Sign in to B4U Cloud and reopen the connection from WordPress.'
  if (status === 403) return 'A workspace administrator can update this connection.'
  if (status === 404) return 'This request has expired or was already used. Check Stores or reopen the connection from WordPress.'
  return 'B4U Cloud could not update this connection. Try again in a moment.'
}

export function ConnectionActions({ id, pending, enabled, canSend, offerTemplates }: {
  id: string; pending?: boolean; enabled?: boolean; canSend?: boolean; offerTemplates?: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  async function change(action: string) {
    if (action === 'disconnect' && !window.confirm('Disconnect this store and remove its event history?')) return
    if (action === 'templates' && !window.confirm('Submit the missing WooCommerce message templates to Meta for approval?')) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const response = await fetch('/api/woocommerce', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setError(action === 'templates' && Array.isArray(result?.failures) && result.failures.length
          ? 'Submission failed for ' + result.failures.join(', ')
          : connectionError(response.status, result?.error))
        return
      }
      if (action === 'templates') {
        setNotice('Missing templates submitted. Check their approval status below.')
      }
      if (pending) router.replace('/connect/woocommerce')
      router.refresh()
    } catch {
      setError('Could not update this connection. Refresh and try again.')
    } finally {
      setBusy(false)
    }
  }
  const button = 'rounded-md border px-3 py-2 text-sm disabled:opacity-50'
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {pending ? (
        <button className={button} disabled={busy} onClick={() => change('approve')}>Connect store</button>
      ) : (
        <>
          <button className={button} disabled={busy || (!enabled && !canSend)}
            onClick={() => change(enabled ? 'pause' : 'enable')}>
            {enabled ? 'Pause sending' : 'Enable WhatsApp sending'}
          </button>
          {offerTemplates && <button className={button} disabled={busy} onClick={() => change('templates')}>Submit starter templates</button>}
          <button className={button} disabled={busy} onClick={() => change('disconnect')}>Disconnect</button>
        </>
      )}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
