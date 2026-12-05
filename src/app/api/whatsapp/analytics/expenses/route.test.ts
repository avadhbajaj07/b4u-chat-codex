import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireRole } from '@/lib/auth/account'
import { GET } from './route'

vi.mock('@/lib/auth/account', () => ({
  requireRole: vi.fn(),
  toErrorResponse: vi.fn((error: Error) =>
    Response.json({ error: error.message }, { status: 500 })
  ),
}))

const sampleDebit = {
  amount: -0.85,
  type: 'broadcast_debit',
  description: 'Campaign',
  metadata: { category: 'MARKETING', recipientsCount: 1 },
  created_at: new Date().toISOString(),
}

function mockAccount(
  walletCurrency: string | null,
  workspaceCurrency: string,
  transactions: (typeof sampleDebit)[] = [],
  ledgerError: Error | null = null,
) {
  const ledger = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn((start: number, end: number) => Promise.resolve({
      data: transactions.slice(start, end + 1),
      error: ledgerError,
    })),
  }
  const supabase = {
    from: vi.fn((table: string) => {
      if (table === 'wallet_transactions') return ledger
      const data = table === 'wallets'
        ? walletCurrency && { currency: walletCurrency }
        : { default_currency: workspaceCurrency }
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
      }
    }),
  }
  vi.mocked(requireRole).mockResolvedValue({
    accountId: 'acc-1',
    userId: 'user-1',
    role: 'admin',
    account: { id: 'acc-1', name: 'Test' },
    supabase: supabase as unknown as SupabaseClient,
  })
  return ledger
}

describe('GET /api/whatsapp/analytics/expenses', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reports debit totals in the wallet currency and respects the template category', async () => {
    const ledger = mockAccount('EUR', 'EUR', [
      sampleDebit,
      { ...sampleDebit, amount: -0.40, metadata: { category: 'UTILITY', recipientsCount: 2 } },
      { ...sampleDebit, amount: -0.30, type: 'message_debit', metadata: { category: 'SERVICE', recipientsCount: 1 } },
    ])

    const response = await GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      currency: 'EUR',
      workspaceCurrency: 'EUR',
      totalExpenses: 1.55,
      expensesThisMonth: 1.55,
      expensesToday: 1.55,
      categoryBreakdown: {
        marketing: { amount: 0.85, count: 1 },
        utility: { amount: 0.40, count: 2 },
        service: { amount: 0.30, count: 1 },
      },
    })
    expect(ledger.eq).toHaveBeenCalledWith('status', 'completed')
  })

  it('uses the workspace currency before any debits are recorded', async () => {
    mockAccount('INR', 'GBP')
    expect(await (await GET()).json()).toMatchObject({
      currency: 'GBP', workspaceCurrency: 'GBP', totalExpenses: 0,
    })
  })

  it('preserves the currency of historical debits when the workspace currency differs', async () => {
    mockAccount('INR', 'USD', [sampleDebit])
    expect(await (await GET()).json()).toMatchObject({
      currency: 'INR', workspaceCurrency: 'USD', totalExpenses: 0.85,
    })
  })

  it('leaves the debit currency unknown when the wallet record is missing', async () => {
    mockAccount(null, 'USD', [sampleDebit])
    expect(await (await GET()).json()).toMatchObject({ currency: null })
  })

  it('includes later pages in the all-time total', async () => {
    const ledger = mockAccount('USD', 'USD', Array.from({ length: 501 }, () => sampleDebit))
    expect(await (await GET()).json()).toMatchObject({ totalExpenses: 425.85 })
    expect(ledger.range).toHaveBeenCalledWith(500, 999)
  })

  it('reports a ledger read failure instead of returning zero spending', async () => {
    mockAccount('USD', 'USD', [], new Error('Ledger unavailable'))
    expect((await GET()).status).toBe(500)
  })
})
