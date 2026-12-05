import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { GET } from './route';
import { ForbiddenError, requireRole } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';

vi.mock('@/lib/auth/account', async (load) => ({
  ...await load<typeof import('@/lib/auth/account')>(),
  requireRole: vi.fn(),
}));
vi.mock('@/lib/flows/admin-client', () => ({ supabaseAdmin: vi.fn() }));

const id = '11111111-1111-4111-8111-111111111111';
const campaign = { id, name: 'December campaign' };
const accountId = 'first-workspace';
const route = (segment: string) => GET(
  new Request(`http://localhost/api/whatsapp/broadcast/${id}/follow-up?segment=${segment}`),
  { params: Promise.resolve({ id }) },
);

function mockSources({
  found = true,
  pages = [[]],
  exclusions = [],
}: {
  found?: boolean;
  pages?: { id: string; contact: { phone: string | null; name: string } }[][];
  exclusions?: string[];
} = {}) {
  const campaignQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: found ? campaign : null, error: null }),
  };
  const recipients = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    overrideTypes: vi.fn(),
  };
  for (const page of pages) recipients.overrideTypes.mockResolvedValueOnce({ data: page, error: null });
  const exclusionQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: exclusions.map((phone) => ({ phone_normalized: phone })), error: null }),
  };
  const supabase = { from: vi.fn((table) => table === 'broadcasts' ? campaignQuery : recipients) };
  vi.mocked(requireRole).mockResolvedValue({
    accountId,
    userId: 'agent-user',
    account: { id: accountId, name: 'Workspace' },
    role: 'agent',
    supabase: supabase as unknown as SupabaseClient,
  });
  vi.mocked(supabaseAdmin).mockReturnValue({
    from: vi.fn().mockReturnValue(exclusionQuery),
  } as unknown as SupabaseClient);
  return { campaignQuery, recipients, exclusionQuery };
}

describe('campaign follow-up audience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fake-test-key');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('requires campaign send permission', async () => {
    vi.mocked(requireRole).mockRejectedValueOnce(new ForbiddenError());
    expect((await route('read')).status).toBe(403);
    expect(requireRole).toHaveBeenCalledWith('agent');
    expect(supabaseAdmin).not.toHaveBeenCalled();
  });

  it('does not load recipients from a campaign outside the current workspace', async () => {
    const { campaignQuery, recipients } = mockSources({ found: false });
    expect((await route('delivered')).status).toBe(404);
    expect(campaignQuery.eq).toHaveBeenCalledWith('account_id', accountId);
    expect(recipients.select).not.toHaveBeenCalled();
  });

  it('rejects an unsupported segment before touching campaign data', async () => {
    const { campaignQuery } = mockSources();
    expect((await route('toString')).status).toBe(400);
    expect(campaignQuery.select).not.toHaveBeenCalled();
  });

  it('pages through the selected status and drops duplicates, missing numbers, and excluded recipients', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      id: String(index),
      contact: { phone: index === 0 ? '+1 (415) 555-0100' : null, name: 'First recipient' },
    }));
    const { recipients, exclusionQuery } = mockSources({
      pages: [firstPage, [
        { id: '100', contact: { phone: '14155550100', name: 'Duplicate' } },
        { id: '101', contact: { phone: '+14155550101', name: 'Excluded' } },
      ]],
      exclusions: ['14155550101'],
    });
    const response = await route('read');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sourceName: campaign.name,
      contacts: [{ phone: '14155550100', name: 'First recipient' }],
      excludedCount: 1,
    });
    expect(recipients.eq).toHaveBeenCalledWith('status', 'read');
    expect(recipients.eq).toHaveBeenCalledWith('contact.account_id', accountId);
    expect(recipients.gt).toHaveBeenCalledWith('id', '99');
    expect(exclusionQuery.eq).toHaveBeenCalledWith('account_id', accountId);
  });

  it('returns no audience when the do-not-contact check cannot run', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    mockSources({ pages: [[{ id: '1', contact: { phone: '+14155550100', name: 'Recipient' } }]] });
    expect((await route('replied')).status).toBe(503);
  });
});
