'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Megaphone,
  MessageSquare,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'

const categories = [
  { key: 'marketing', label: 'Marketing', Icon: Megaphone, card: 'border-purple-500/20 bg-purple-500/5', heading: 'text-purple-600 dark:text-purple-400' },
  { key: 'utility', label: 'Utility', Icon: Zap, card: 'border-blue-500/20 bg-blue-500/5', heading: 'text-blue-600 dark:text-blue-400' },
  { key: 'service', label: 'Service', Icon: MessageSquare, card: 'border-emerald-500/20 bg-emerald-500/5', heading: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'auth', label: 'Authentication', Icon: ShieldCheck, card: 'border-amber-500/20 bg-amber-500/5', heading: 'text-amber-600 dark:text-amber-400' },
] as const

interface ExpenseData {
  currency: string | null
  workspaceCurrency: string
  totalExpenses: number
  expensesThisMonth: number
  expensesToday: number
  categoryBreakdown: {
    marketing: { amount: number; count: number }
    utility: { amount: number; count: number }
    service: { amount: number; count: number }
    auth: { amount: number; count: number }
  }
}

export function MetaExpenseCard() {
  const [data, setData] = useState<ExpenseData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    fetch('/api/whatsapp/analytics/expenses', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (mounted && json) setData(json)
      })
      .catch((err) => console.error('[MetaExpenseCard] fetch error:', err))
      .finally(() => {
        if (mounted) setLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [])

  if (loading) {
    return (
      <Card className="border border-border/80 shadow-xs">
        <CardContent className="p-6">
          <div className="h-28 animate-pulse rounded-xl bg-muted/60" />
        </CardContent>
      </Card>
    )
  }

  const amountFormatter = data?.currency
    ? new Intl.NumberFormat(undefined, { style: 'currency', currency: data.currency })
    : null
  const formatAmount = (amount: number) => amountFormatter?.format(amount) ?? '—'

  return (
    <Card className="border border-border/80 bg-card shadow-xs transition-all hover:border-primary/30">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
                <Wallet aria-hidden="true" className="h-4 w-4" />
              </div>
              <CardTitle className="text-base font-bold">WhatsApp Wallet Spending</CardTitle>
            </div>
            <CardDescription className="text-xs text-muted-foreground">
              b4u.chat wallet debits before refunds. See Meta Billing for Meta’s charges.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            {data?.currency && <Badge variant="secondary">{data.currency}</Badge>}
            <Link
              href="/settings?tab=wallet"
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
            >
              Manage Wallet
            </Link>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {!data && <p className="text-sm text-muted-foreground">Wallet spending is temporarily unavailable.</p>}
        {data && !data.currency && (
          <p className="text-sm text-muted-foreground">Amounts are unavailable because the wallet currency is missing.</p>
        )}
        {data?.currency && data.currency !== data.workspaceCurrency && (
          <p className="text-sm text-muted-foreground">
            Recorded in {data.currency}. Your workspace currency is {data.workspaceCurrency}.
          </p>
        )}
        {data && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { label: 'Total debits', amount: data.totalExpenses },
                { label: 'This month (UTC)', amount: data.expensesThisMonth },
                { label: 'Today (UTC)', amount: data.expensesToday },
              ].map(({ label, amount }) => (
                <div key={label} className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                  <p className="text-xs font-medium text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                    {formatAmount(amount)}
                  </p>
                </div>
              ))}
            </div>

            {/* Category Breakdown Chips */}
            <div>
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Wallet Debits by Message Category
              </span>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {categories.map(({ key, label, Icon, card, heading }) => (
                  <div key={key} className={`rounded-lg border p-3 ${card}`}>
                    <div className={`flex items-center gap-1.5 text-xs font-semibold ${heading}`}>
                      <Icon aria-hidden="true" className="size-3.5" />
                      {label}
                    </div>
                    <p className="mt-1 text-base font-bold text-foreground">
                      {formatAmount(data.categoryBreakdown[key].amount)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
