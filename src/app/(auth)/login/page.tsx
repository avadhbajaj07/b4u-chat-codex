'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { connectionLoginDestination } from '@/lib/codex/login-next';
import { B4uBrand } from '@/components/layout/b4u-brand';

// `useSearchParams` opts the component out of static prerendering
// unless it sits under a Suspense boundary. We split the form into
// a child component so the outer page can prerender the chrome
// (background, card frame) while the form hydrates with the query
// string on the client.
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const searchParams = useSearchParams();
  // Forwarded from `/join/<token>` when the visitor already has an
  // account. After a successful sign-in we send them to the join
  // page to accept rather than to /dashboard.
  const inviteToken = searchParams.get('invite');
  const connectionNext = connectionLoginDestination(searchParams.get('next'));
  const t = useTranslations('LoginPage');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const supabase = createClient();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Full-page navigation (not router.push) so the browser issues a
    // fresh top-level request that carries the just-written Supabase
    // auth cookies to the middleware gating /dashboard. A soft
    // client-side navigation can reach the protected route before the
    // server observes the new session, so the middleware bounces it
    // back to /login — which looks like the page "just refreshing"
    // instead of signing in (issue #365). Mirrors the deliberate full
    // reload the invite-accept flow already uses in join/[token].
    const destination = inviteToken
      ? `/join/${encodeURIComponent(inviteToken)}`
      : connectionNext ?? '/dashboard';
    window.location.href = destination;
  };

  const handleFacebookLogin = async () => {
    setError(null);
    setLoading(true);
    const callback = new URL('/auth/callback', window.location.origin);
    const next = inviteToken ? `/join/${encodeURIComponent(inviteToken)}` : connectionNext;
    if (next) callback.searchParams.set('next', next);
    const redirectTo = callback.toString();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "facebook",
      options: {
        redirectTo,
        scopes: "email,public_profile",
      },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-[#11142b] px-4 py-6 sm:p-10">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-white/15 shadow-2xl lg:grid-cols-[0.85fr_1fr]">
        <div
          aria-hidden="true"
          className="hidden min-h-[34rem] bg-[#1c2048] bg-[radial-gradient(ellipse_at_22%_22%,#7665eb,transparent_52%),radial-gradient(ellipse_at_75%_82%,#3e66b1,transparent_55%)] lg:grid lg:place-items-center"
        >
          <div className="grid size-60 -rotate-12 place-items-center rounded-[45%] border border-white/35">
            <div className="grid size-44 rotate-45 place-items-center rounded-[45%] border border-white/45">
              <div className="size-16 rounded-full bg-[#a69bff] shadow-[0_0_60px_#a69bff]" />
            </div>
          </div>
        </div>
        <Card className="bg-card min-w-0 rounded-none border-0 py-9 sm:px-10 sm:py-14">
          <CardHeader className="gap-3">
            <div className="text-foreground mb-3">
              <B4uBrand />
            </div>
            <CardTitle className="text-foreground text-2xl tracking-tight">
              {inviteToken ? t('titleAccept') : t('titleWelcome')}
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {inviteToken ? t('descAccept') : t('descWelcome')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogin} className="flex flex-col gap-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400"
                >
                  {error}
                </div>
              )}

              <div className="flex flex-col gap-2">
                <Label htmlFor="email" className="text-muted-foreground">
                  {t('emailLabel')}
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder={t('emailPlaceholder')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-muted-foreground">
                    {t('passwordLabel')}
                  </Label>
                  <Link
                    href="/forgot-password"
                    className="text-primary hover:text-primary/80 text-sm"
                  >
                    {t('forgotPassword')}
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder={t('passwordPlaceholder')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="border-border bg-muted text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/20"
                />
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="bg-primary text-primary-foreground hover:bg-primary/90 mt-2 h-11 w-full disabled:opacity-50"
              >
                {loading ? t('signingIn') : t('signIn')}
              </Button>
            </form>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">Or continue with</span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={handleFacebookLogin}
              disabled={loading}
              className="w-full h-10 border-border bg-card hover:bg-muted text-foreground flex items-center justify-center gap-2 font-medium"
            >
              <svg aria-hidden="true" className="h-5 w-5 fill-[#1877F2]" viewBox="0 0 24 24">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
              </svg>
              Continue with Facebook
            </Button>

            <p className="text-muted-foreground mt-6 text-center text-sm">
              {t('noAccount')}{' '}
              <Link
                href={
                  inviteToken
                    ? `/signup?invite=${encodeURIComponent(inviteToken)}`
                    : '/signup'
                }
                className="text-primary hover:text-primary/80"
              >
                {t('createAccount')}
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
