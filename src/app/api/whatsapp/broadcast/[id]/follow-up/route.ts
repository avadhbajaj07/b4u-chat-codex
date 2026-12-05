import { requireRole, toErrorResponse } from '@/lib/auth/account';
import type { BroadcastCsvContact } from '@/lib/broadcast-csv';
import { isFollowUpSegment } from '@/lib/broadcast-follow-up';
import { dedupeByPhone, normalizeKey } from '@/lib/contacts/dedupe';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { isValidE164 } from '@/lib/whatsapp/phone-utils';

const PAGE_SIZE = 100;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type RecipientRow = {
  id: string;
  contact: { phone: string | null; name: string | null };
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { accountId, supabase } = await requireRole('agent');
    const { id } = await params;
    const segment = new URL(request.url).searchParams.get('segment');
    if (!isFollowUpSegment(segment)) {
      return Response.json({ error: 'Choose a valid follow-up segment.' }, { status: 400 });
    }
    if (!UUID.test(id)) return Response.json({ error: 'Campaign not found.' }, { status: 404 });

    const { data: campaign, error } = await supabase
      .from('broadcasts')
      .select('id, name')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle();
    if (error) throw error;
    if (!campaign) return Response.json({ error: 'Campaign not found.' }, { status: 404 });

    const contacts: BroadcastCsvContact[] = [];
    let cursor: string | undefined;
    for (;;) {
      const query = supabase
        .from('broadcast_recipients')
        .select('id, contact:contacts!inner(phone, name)')
        .eq('broadcast_id', campaign.id)
        .eq('contact.account_id', accountId)
        .eq('status', segment)
        .order('id')
        .limit(PAGE_SIZE);
      if (cursor) query.gt('id', cursor);

      const { data: rows, error: rowsError } = await query.overrideTypes<RecipientRow[], { merge: false }>();
      if (rowsError) throw rowsError;
      for (const { contact } of rows) {
        const phone = normalizeKey(contact.phone ?? '');
        if (isValidE164(phone)) contacts.push({ phone, name: contact.name ?? undefined });
      }
      if (rows.length < PAGE_SIZE) break;
      cursor = rows[rows.length - 1].id;
    }

    const { unique } = dedupeByPhone(contacts);
    const excluded = new Set<string>();
    if (unique.length > 0) {
      // The legacy exclusion policy matches profiles.id to auth.uid().
      // Read these rows with the service client after authorizing the
      // campaign, and scope every lookup to the caller's workspace.
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
        return Response.json({ error: 'The do-not-contact list could not be verified.' }, { status: 503 });
      }
      const admin = supabaseAdmin();
      for (let offset = 0; offset < unique.length; offset += PAGE_SIZE) {
        const { data: entries, error: exclusionError } = await admin
          .from('broadcast_exclusions')
          .select('phone_normalized')
          .eq('account_id', accountId)
          .in('phone_normalized', unique.slice(offset, offset + PAGE_SIZE).map((contact) => contact.phone));
        if (exclusionError) throw exclusionError;
        for (const entry of entries) excluded.add(entry.phone_normalized);
      }
    }

    return Response.json({
      sourceName: campaign.name,
      contacts: unique.filter((contact) => !excluded.has(contact.phone)),
      excludedCount: excluded.size,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
