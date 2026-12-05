import { createClient } from '@/lib/supabase/server';
import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = requestUrl.searchParams.get('next');
  const destination = new URL('/dashboard', requestUrl.origin);
  if (next?.startsWith('/')) {
    const requested = new URL(next, requestUrl.origin);
    if (requested.origin === destination.origin) {
      destination.pathname = requested.pathname;
      destination.search = requested.search;
    }
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(destination);
    }
    console.error('OAuth exchange error:', error);
  }

  return NextResponse.redirect(new URL('/login?error=oauth_failed', requestUrl.origin));
}
