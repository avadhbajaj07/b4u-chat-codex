'use client';

import { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  Phone,
  ArrowLeftRight,
  ShieldCheck,
  X,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  KeyRound,
  Hash,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

declare global {
  interface Window {
    FB?: any;
    fbAsyncInit?: () => void;
  }
}

interface ConnectWhatsAppModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

type NumberScenario = 'new_number' | 'active_wa_app' | 'migrate_bsp';

export function ConnectWhatsAppModal({ open, onClose, onSuccess }: ConnectWhatsAppModalProps) {
  const [mode, setMode] = useState<'facebook' | 'manual'>('facebook');
  const [manualPhoneId, setManualPhoneId] = useState('');
  const [manualWabaId, setManualWabaId] = useState('');
  const [manualAccessToken, setManualAccessToken] = useState('');
  const [isManualSaving, setIsManualSaving] = useState(false);
  const [scenario, setScenario] = useState<NumberScenario>('active_wa_app');
  const [confirmedOtp, setConfirmedOtp] = useState(true);
  const [isLaunching, setIsLaunching] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [serverSecretConfigured, setServerSecretConfigured] = useState<boolean | null>(null);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = manualPhoneId.replace(/\D/g, '');
    const cleanWaba = manualWabaId.replace(/\D/g, '');

    if (!cleanPhone) {
      toast.error('Please enter a valid numeric Phone Number ID.');
      return;
    }

    setIsManualSaving(true);
    try {
      const payload: Record<string, string> = {
        phone_number_id: cleanPhone,
      };
      if (cleanWaba) payload.waba_id = cleanWaba;
      if (manualAccessToken.trim()) payload.access_token = manualAccessToken.trim();

      const res = await fetch('/api/whatsapp/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to save configuration');
      }

      toast.success(
        data.phone_info?.verified_name
          ? `WhatsApp Connected (${data.phone_info.verified_name})!`
          : 'WhatsApp Connected Successfully!'
      );
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect WhatsApp';
      toast.error(msg);
    } finally {
      setIsManualSaving(false);
    }
  };

  // Embedded Signup Meta Config
  const appId = process.env.NEXT_PUBLIC_META_APP_ID?.trim() || '';
  const configId = process.env.NEXT_PUBLIC_META_CONFIGURATION_ID?.trim() || '';
  const redirectUri = typeof window !== 'undefined'
    ? `${window.location.origin}/api/whatsapp/oauth/callback`
    : 'https://b4u.chat/api/whatsapp/oauth/callback';

  // Captured data from Meta postMessage & FB.login
  const sessionDataRef = useRef<{ waba_id?: string; phone_number_id?: string }>({});
  const isHandlingCodeRef = useRef(false);

  // Check server configuration status on modal open
  useEffect(() => {
    if (!open) return;
    fetch('/api/whatsapp/config')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.meta_app_secret_configured === 'boolean') {
          setServerSecretConfigured(data.meta_app_secret_configured);
        }
      })
      .catch(() => {});
  }, [open]);

  // Load and initialize Facebook JavaScript SDK if not already done by layout
  useEffect(() => {
    if (!appId || typeof window === 'undefined') return;

    window.fbAsyncInit = function () {
      if (window.FB) {
        window.FB.init({
          appId: appId,
          cookie: true,
          xfbml: false,
          version: 'v22.0',
        });
        console.log('[FB SDK] Initialized with App ID:', appId);
      }
    };

    if (!document.getElementById('facebook-jssdk')) {
      const script = document.createElement('script');
      script.id = 'facebook-jssdk';
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      document.body.appendChild(script);
    } else if (window.FB) {
      try {
        window.FB.init({
          appId: appId,
          cookie: true,
          xfbml: false,
          version: 'v22.0',
        });
      } catch (err) {
        console.warn('[FB SDK] Re-init notice:', err);
      }
    }
  }, [appId]);

  // Listen for Embedded Signup completion message from Facebook popup or callback
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const isFacebook = typeof event.origin === 'string' && event.origin.endsWith('facebook.com');
      const isSelf = typeof window !== 'undefined' && event.origin === window.location.origin;
      if (!isFacebook && !isSelf) return;

      try {
        const payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;

        // Event from Meta Embedded Signup popup
        if (payload.type === 'WA_EMBEDDED_SIGNUP') {
          console.log('[Embedded Signup Message Event]:', payload);
          if (
            payload.event === 'FINISH' ||
            payload.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' ||
            payload.event === 'FINISH_ONLY_WABA'
          ) {
            const { phone_number_id, waba_id } = payload.data || {};
            sessionDataRef.current = {
              phone_number_id: phone_number_id || sessionDataRef.current.phone_number_id,
              waba_id: waba_id || sessionDataRef.current.waba_id,
            };
            toast.info('WhatsApp Business account authorized! Finalizing connection...', {
              id: 'wa-shared-toast',
              duration: 6000,
            });
            if (waba_id) {
              completeBackendExchange(undefined, waba_id, phone_number_id);
            }
          } else if (payload.event === 'CANCEL') {
            setIsLaunching(false);
          } else if (payload.event === 'ERROR') {
            toast.error(payload.data?.error_message || 'WhatsApp Onboarding Error');
            setIsLaunching(false);
          }
        }

        // Response from popup OAuth redirect fallback
        if (payload.type === 'WA_EMBEDDED_SIGNUP_SUCCESS') {
          toast.success('WhatsApp Business Account authorized successfully!');
          onSuccess?.();
          onClose();
        } else if (payload.type === 'WA_EMBEDDED_SIGNUP_ERROR') {
          toast.error(payload.error || 'WhatsApp connection failed.');
          setIsLaunching(false);
        }
      } catch {
        // Ignore unparseable postMessages from browser extensions
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onClose, onSuccess]);

  if (!open) return null;

  const completeBackendExchange = async (
    code?: string,
    explicitWabaId?: string,
    explicitPhoneId?: string
  ) => {
    if (isHandlingCodeRef.current) return;
    isHandlingCodeRef.current = true;
    setIsSyncing(true);

    try {
      toast.loading('Linking your WhatsApp Business Account...', { id: 'wa-onboarding' });

      if (!explicitWabaId) {
        // Brief tick in case sessionInfo postMessage with waba_id is in flight
        await new Promise((resolve) => setTimeout(resolve, 500));
      }

      const payload: Record<string, any> = {
        waba_id: explicitWabaId || sessionDataRef.current.waba_id,
        phone_number_id: explicitPhoneId || sessionDataRef.current.phone_number_id,
      };
      if (code) {
        payload.code = code;
      }

      console.log('[Embedded Signup] Completing backend handshake with payload:', payload);

      const res = await fetch('/api/whatsapp/oauth/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to complete WhatsApp connection');
      }

      toast.success('WhatsApp Business Account connected successfully!', { id: 'wa-onboarding' });
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'WhatsApp connection failed';
      console.error('[Embedded Signup Handshake Error]:', err);
      if (code) {
        toast.error(msg, { id: 'wa-onboarding' });
      }
    } finally {
      setIsLaunching(false);
      setIsSyncing(false);
      isHandlingCodeRef.current = false;
    }
  };

  const handleContinueWithFacebook = () => {
    if (!appId || !configId) {
      toast.error('Meta Embedded Signup is not configured. Use manual setup or add the Meta app and configuration IDs.');
      return;
    }
    if (!confirmedOtp) {
      toast.error('Please confirm the verification requirement before proceeding.');
      return;
    }

    setIsLaunching(true);
    isHandlingCodeRef.current = false;
    sessionDataRef.current = {};

    const extrasPayload: Record<string, any> = {
      version: 'v4',
      sessionInfoVersion: '3',
      setup: {},
    };
    if (scenario === 'active_wa_app') {
      extrasPayload.featureType = 'whatsapp_business_app_onboarding';
      extrasPayload.coex = true;
    }

    const fb = typeof window !== 'undefined' ? window.FB : null;

    // Official Meta Flow: Facebook JavaScript SDK FB.login (synchronous to preserve user gesture)
    if (fb) {
      console.log('[Embedded Signup] Launching via FB.login...');
      fb.login(
        (response: any) => {
          console.log('[FB.login response]:', response);
          if (response.authResponse?.code) {
            completeBackendExchange(response.authResponse.code);
          } else {
            console.warn('[FB.login] No authResponse code returned:', response);
            setIsLaunching(false);
          }
        },
        {
          config_id: configId,
          response_type: 'code',
          override_default_response_type: true,
          extras: extrasPayload,
        }
      );
    } else {
      // Fallback: If FB SDK is blocked by browser ad blocker, use standard OAuth dialog
      console.log('[Embedded Signup] FB SDK not loaded, using direct dialog popup...');
      const targetUrl = `https://www.facebook.com/v22.0/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(
        redirectUri
      )}&config_id=${configId}&response_type=code&extras=${encodeURIComponent(JSON.stringify(extrasPayload))}`;

      const width = 600;
      const height = 750;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;

      const popup = window.open(
        targetUrl,
        'MetaEmbeddedSignup',
        `width=${width},height=${height},top=${top},left=${left},scrollbars=yes,status=no,toolbar=no`
      );

      if (!popup || popup.closed || typeof popup.closed === 'undefined') {
        window.location.href = targetUrl;
      } else {
        popup.focus();
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 max-w-2xl w-full p-6 sm:p-8 relative">
        {/* Header */}
        <div className="flex items-center justify-between pb-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <MessageSquare className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Connect WhatsApp Business API</h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Selector Tabs */}
        <div className="flex border-b border-slate-100 my-4 gap-6">
          <button
            type="button"
            onClick={() => setMode('facebook')}
            className={`pb-3 text-sm font-semibold transition-all border-b-2 flex items-center gap-2 ${
              mode === 'facebook'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
              <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
            </svg>
            Facebook Quick Connect
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`pb-3 text-sm font-semibold transition-all border-b-2 flex items-center gap-2 ${
              mode === 'manual'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            Direct API Credentials
            <span className="ml-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
              Bypasses Popup
            </span>
          </button>
        </div>

        {mode === 'manual' ? (
          /* ── MANUAL SETUP FORM ──────────────────────────────── */
          <form onSubmit={handleManualSubmit} className="space-y-4 my-4">
            <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-950 flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <strong>Direct Connection:</strong> Connect your WhatsApp number directly without the Facebook popup. Perfect if you encountered Meta Error (#3441003) or already have a Cloud API number under your Meta Business Manager.
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Phone Number ID <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Hash className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="e.g. 1357191894147263 (Digits only)"
                  value={manualPhoneId}
                  onChange={(e) => setManualPhoneId(e.target.value.replace(/\D/g, ''))}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 text-slate-900 text-sm outline-hidden transition-all"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Found in Meta Business Suite / Developer Portal &gt; WhatsApp &gt; API Setup.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                WhatsApp Business Account ID (WABA ID)
              </label>
              <div className="relative">
                <Hash className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="e.g. 4280523502212476 (Optional)"
                  value={manualWabaId}
                  onChange={(e) => setManualWabaId(e.target.value.replace(/\D/g, ''))}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 text-slate-900 text-sm outline-hidden transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Meta Access Token (Optional)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  placeholder="Leave blank to use Server System Token automatically"
                  value={manualAccessToken}
                  onChange={(e) => setManualAccessToken(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 text-slate-900 text-sm outline-hidden transition-all font-mono text-xs"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                If omitted, the server Tech Provider System User Token is used automatically.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={isManualSaving}
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isManualSaving || !manualPhoneId.trim()}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold shadow-md shadow-indigo-200 hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2"
              >
                {isManualSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    Connecting...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Verify &amp; Link Number
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* ── FACEBOOK EMBEDDED SIGNUP FLOW ──────────────────── */
          <>
            {/* Direct setup callout */}
            <div className="my-3 p-3 bg-slate-50 rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-600">
              <span>Seeing Meta popup error (#3441003) or already have a Cloud API number?</span>
              <button
                type="button"
                onClick={() => setMode('manual')}
                className="font-bold text-indigo-600 hover:underline shrink-0"
              >
                Switch to Direct Setup &rarr;
              </button>
            </div>

            {/* Server Setup Notice if META_APP_SECRET is not configured */}
            {serverSecretConfigured === false && (
              <div className="my-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <div className="flex items-center gap-2 font-bold mb-1.5 text-amber-800">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Deployment Configuration: META_APP_SECRET is not configured</span>
                </div>
                <p className="text-amber-800 leading-relaxed mb-2">
                  Meta requires your <strong>App Secret</strong> on the server to finish linking WhatsApp. Please copy it from:
                </p>
                <a
                  href="https://developers.facebook.com/apps/1543169234022851/settings/basic/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-indigo-700 underline hover:text-indigo-900"
                >
                  Meta App Dashboard &gt; Settings &gt; Basic &gt; App Secret ↗
                </a>
                <p className="text-amber-700 mt-2">
                  Add it in your <strong>Vercel Project Settings &gt; Environment Variables</strong> as <code>META_APP_SECRET</code>, then redeploy.
                </p>
              </div>
            )}

            {/* 3 Scenario Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4">
              {/* Option 1: Existing WA Business app (Coexistence) */}
              <div
                onClick={() => setScenario('active_wa_app')}
                className={`p-4 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                  scenario === 'active_wa_app'
                    ? 'border-emerald-600 bg-emerald-50/40 shadow-xs ring-1 ring-emerald-600/30'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center">
                      <MessageSquare className="w-4 h-4" />
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        scenario === 'active_wa_app' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300'
                      }`}
                    >
                      {scenario === 'active_wa_app' && <CheckCircle2 className="w-3.5 h-3.5 fill-white text-emerald-600" />}
                    </div>
                  </div>
                  <p className="text-xs font-bold text-slate-900 leading-snug">
                    Use Existing WhatsApp Business Number
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                    <strong>Coexistence Mode:</strong> Keep using your mobile app! API &amp; phone app work simultaneously on the same number.
                  </p>
                </div>
                <div className="mt-3">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-[10px] font-bold text-emerald-700">
                    Recommended (Coexistence)
                  </span>
                  <p className="text-[10px] text-emerald-600 font-medium mt-1">
                    No app deletion • Zero chat loss
                  </p>
                </div>
              </div>

              {/* Option 2: New Number */}
              <div
                onClick={() => setScenario('new_number')}
                className={`p-4 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                  scenario === 'new_number'
                    ? 'border-indigo-600 bg-indigo-50/40 shadow-xs ring-1 ring-indigo-600/30'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        scenario === 'new_number' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'
                      }`}
                    >
                      {scenario === 'new_number' && <CheckCircle2 className="w-3.5 h-3.5 fill-white text-indigo-600" />}
                    </div>
                  </div>
                  <p className="text-xs font-bold text-slate-900 leading-snug">
                    Use a New / Dedicated Phone Number
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                    For a fresh SIM card or virtual number not currently registered on WhatsApp.
                  </p>
                </div>
                <span className="text-[11px] font-medium text-slate-500 mt-3">
                  Fresh Cloud API Number
                </span>
              </div>

              {/* Option 3: Migrate from BSP */}
              <div
                onClick={() => setScenario('migrate_bsp')}
                className={`p-4 rounded-2xl border-2 cursor-pointer transition-all flex flex-col justify-between ${
                  scenario === 'migrate_bsp'
                    ? 'border-purple-600 bg-purple-50/40 shadow-xs ring-1 ring-purple-600/30'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center">
                      <ArrowLeftRight className="w-4 h-4" />
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                        scenario === 'migrate_bsp' ? 'border-purple-600 bg-purple-600 text-white' : 'border-slate-300'
                      }`}
                    >
                      {scenario === 'migrate_bsp' && <CheckCircle2 className="w-3.5 h-3.5 fill-white text-purple-600" />}
                    </div>
                  </div>
                  <p className="text-xs font-bold text-slate-900 leading-snug">
                    Migrate from Another BSP
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                    Switch from Twilio, Wati, Interakt, or AiSensy to SandeshAI at 0% markup.
                  </p>
                </div>
                <span className="text-[11px] font-medium text-purple-600 mt-3">
                  Keep WABA &amp; Number
                </span>
              </div>
            </div>

            {/* Verification Checkbox */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 mb-6">
              <div className="flex items-center gap-2 mb-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-800">Verification Requirements</span>
              </div>
              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmedOtp}
                  onChange={(e) => setConfirmedOtp(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded-sm text-indigo-600 border-slate-300 focus:ring-indigo-500"
                />
                {scenario === 'active_wa_app' ? (
                  <span>
                    I confirm this number is active in the <strong>WhatsApp Business app</strong> on my phone to approve the in-app confirmation notification / code.
                  </span>
                ) : scenario === 'new_number' ? (
                  <span>
                    I confirm that I can receive an <strong>OTP (One-Time Password)</strong> via SMS or Phone Call on this phone number.
                  </span>
                ) : (
                  <span>
                    I confirm that I have access to the Meta Business Manager and 2FA PIN for this number.
                  </span>
                )}
              </label>
            </div>

            {isLaunching && (
              <div className="p-3 mb-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Facebook Onboarding In Progress:</strong>{' '}
                  {scenario === 'active_wa_app' ? (
                    <>
                      Meta is linking your existing WhatsApp Business app. Approve the prompt on your mobile phone if requested. Once you see the green success notification, close the popup to finish.
                    </>
                  ) : (
                    <>
                      Complete the steps in Meta&apos;s popup. Once you see the confirmation toast, close the popup window or click Finish to complete.
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Action Footer */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-100">
              <p className="text-[11px] text-slate-400 text-center sm:text-left">
                By continuing, you agree to our{' '}
                <a href="/terms" target="_blank" className="underline hover:text-slate-600">
                  Terms
                </a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" className="underline hover:text-slate-600">
                  Privacy Policy
                </a>
              </p>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  onClick={onClose}
                  disabled={isLaunching || isSyncing}
                  className="w-1/2 sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleContinueWithFacebook}
                  disabled={isLaunching || isSyncing}
                  className="w-1/2 sm:w-auto px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-semibold shadow-md shadow-blue-200 hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2"
                >
                  {isSyncing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      Linking Account...
                    </>
                  ) : isLaunching ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      Waiting for Meta...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24">
                        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                      </svg>
                      Continue with Facebook
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
