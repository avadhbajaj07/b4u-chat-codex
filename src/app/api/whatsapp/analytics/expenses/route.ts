import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { DEFAULT_CURRENCY } from '@/lib/currency'

export async function GET() {
  try {
    const { accountId, supabase } = await requireRole('viewer')

    const [wallet, workspace] = await Promise.all([
      supabase.from('wallets').select('currency').eq('account_id', accountId).maybeSingle(),
      supabase.from('accounts').select('default_currency').eq('id', accountId).maybeSingle(),
    ])
    if (wallet.error || workspace.error) {
      throw new Error('Could not load the account currency')
    }

    const walletCurrency = wallet.data?.currency?.trim().toUpperCase()
    const configuredCurrency = workspace.data?.default_currency?.trim().toUpperCase()
    const workspaceCurrency = configuredCurrency && /^[A-Z]{3}$/.test(configuredCurrency)
      ? configuredCurrency
      : DEFAULT_CURRENCY

    const now = new Date()
    const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    const startOfMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)

    let totalExpenses = 0
    let expensesThisMonth = 0
    let expensesToday = 0

    const categoryBreakdown = {
      marketing: { amount: 0, count: 0 },
      utility: { amount: 0, count: 0 },
      service: { amount: 0, count: 0 },
      auth: { amount: 0, count: 0 },
    }

    // Daily buckets for the last 30 days
    const dailyMap: Record<string, { date: string; amount: number; count: number }> = {}

    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000)
      const dateStr = d.toISOString().split('T')[0]
      dailyMap[dateStr] = { date: dateStr, amount: 0, count: 0 }
    }

    const pageSize = 500
    for (let offset = 0; ; offset += pageSize) {
      const { data: debits, error } = await supabase
        .from('wallet_transactions')
        .select('amount, type, description, metadata, created_at')
        .eq('account_id', accountId)
        .in('type', ['message_debit', 'broadcast_debit'])
        .eq('status', 'completed')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + pageSize - 1)

      if (error) throw new Error('Could not load wallet debits')

      for (const tx of debits) {
        const cost = Math.abs(Number(tx.amount) || 0)
        totalExpenses += cost

        const createdAt = Date.parse(tx.created_at)
        if (createdAt >= startOfMonth) {
          expensesThisMonth += cost
        }
        if (createdAt >= startOfToday) {
          expensesToday += cost
        }

        // Identify category
        const meta = (tx.metadata || {}) as Record<string, unknown>
        const rawCat = String(meta.category || '').toUpperCase()
        const desc = String(tx.description || '').toUpperCase()
        const recipientsCount = Number(meta.recipientsCount) || 1

        const category = rawCat || desc
        const bucket = category.includes('MARKETING') ? 'marketing'
          : category.includes('UTILITY') ? 'utility'
          : category.includes('AUTH') ? 'auth'
          : category.includes('SERVICE') || tx.type !== 'broadcast_debit' ? 'service'
          : 'marketing'
        categoryBreakdown[bucket].amount += cost
        categoryBreakdown[bucket].count += recipientsCount

        const txDate = new Date(createdAt).toISOString().split('T')[0]
        if (dailyMap[txDate]) {
          dailyMap[txDate].amount += cost
          dailyMap[txDate].count += recipientsCount
        }
      }

      if (debits.length < pageSize) break
    }

    // Round amounts to 2 decimal places
    totalExpenses = Math.round(totalExpenses * 100) / 100
    expensesThisMonth = Math.round(expensesThisMonth * 100) / 100
    expensesToday = Math.round(expensesToday * 100) / 100

    categoryBreakdown.marketing.amount = Math.round(categoryBreakdown.marketing.amount * 100) / 100
    categoryBreakdown.utility.amount = Math.round(categoryBreakdown.utility.amount * 100) / 100
    categoryBreakdown.service.amount = Math.round(categoryBreakdown.service.amount * 100) / 100
    categoryBreakdown.auth.amount = Math.round(categoryBreakdown.auth.amount * 100) / 100

    const dailyExpenses = Object.values(dailyMap).map((d) => ({
      ...d,
      amount: Math.round(d.amount * 100) / 100,
    }))

    // Existing debit amounts are denominated in the wallet's currency.
    // The workspace preference can safely format a zero with no recorded spend.
    const currency = totalExpenses === 0
      ? workspaceCurrency
      : walletCurrency && /^[A-Z]{3}$/.test(walletCurrency) ? walletCurrency : null

    return NextResponse.json({
      currency,
      workspaceCurrency,
      totalExpenses,
      expensesThisMonth,
      expensesToday,
      categoryBreakdown,
      dailyExpenses,
    })
  } catch (error) {
    return toErrorResponse(error)
  }
}
