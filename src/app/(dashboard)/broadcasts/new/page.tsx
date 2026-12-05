'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { toast } from 'sonner';
import { MessageTemplate } from '@/types';
import { Step1ChooseTemplate } from '@/components/broadcasts/step1-choose-template';
import { Step2SelectAudience, AudienceConfig } from '@/components/broadcasts/step2-select-audience';
import { Step3Personalize } from '@/components/broadcasts/step3-personalize';
import { Step4ScheduleSend } from '@/components/broadcasts/step4-schedule-send';
import { useBroadcastSending } from '@/hooks/use-broadcast-sending';
import type { BroadcastCsvContact } from '@/lib/broadcast-csv';
import { FOLLOW_UP_SEGMENTS, isFollowUpSegment, type FollowUpSegment } from '@/lib/broadcast-follow-up';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';

const steps = [
  { label: 'template', key: 'template' },
  { label: 'audience', key: 'audience' },
  { label: 'personalize', key: 'personalize' },
  { label: 'send', key: 'send' },
] as const;

type FollowUpPayload = {
  sourceName: string;
  contacts: BroadcastCsvContact[];
  excludedCount: number;
};

async function loadFollowUp(source: string, segment: FollowUpSegment, signal?: AbortSignal): Promise<FollowUpPayload> {
  const url = `/api/whatsapp/broadcast/${encodeURIComponent(source)}/follow-up?segment=${segment}`;
  const response = await fetch(url, { cache: 'no-store', signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not load the follow-up audience.');
  return result;
}

export default function NewBroadcastPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading campaign builder…</p>}>
      <NewBroadcastEntry />
    </Suspense>
  );
}

function NewBroadcastEntry() {
  const params = useSearchParams();
  const source = params.get('source');
  const segment = params.get('segment');
  if (source === null && segment === null) return <NewBroadcastWizard />;

  if (!source || !isFollowUpSegment(segment)) {
    return <FollowUpUnavailable message="This campaign follow-up link is incomplete." />;
  }
  return <NewBroadcastWizard key={`${source}:${segment}`} source={source} segment={segment} />;
}

function FollowUpUnavailable({ message }: { message: string }) {
  return (
    <div className="space-y-3">
      <p role="status" className="text-sm text-muted-foreground">{message}</p>
      <Link href="/broadcasts/new" className="text-sm text-primary underline">Start a different campaign</Link>
    </div>
  );
}

function NewBroadcastWizard({ source, segment }: { source?: string; segment?: FollowUpSegment }) {
  const router = useRouter();
  const t = useTranslations('Broadcasts.new');
  const { accountId } = useAuth();
  const { createAndSendBroadcast, isProcessing, progress } = useBroadcastSending();

  const [currentStep, setCurrentStep] = useState(0);
  const [template, setTemplate] = useState<MessageTemplate | null>(null);
  const [audience, setAudience] = useState<AudienceConfig>({ type: source ? 'paste' : 'all' });
  const [followUp, setFollowUp] = useState<FollowUpPayload | null>(null);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const submitting = useRef(false);
  const [checkingFollowUp, setCheckingFollowUp] = useState(false);
  const [variables, setVariables] = useState<
    Record<string, { type: 'static' | 'field' | 'custom_field' | 'csv_column'; value: string }>
  >({});
  const [headerMediaUrl, setHeaderMediaUrl] = useState('');
  const [buttonParams, setButtonParams] = useState<Record<number, string>>({});
  const [name, setName] = useState('');
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);

  useEffect(() => {
    if (source && segment) {
      const controller = new AbortController();
      void loadFollowUp(source, segment, controller.signal)
        .then((payload) => {
          if (controller.signal.aborted) return;
          setFollowUp(payload);
          setAudience({
            type: 'paste',
            csvContacts: payload.contacts,
            excludeExistingContacts: false,
            excludePreviouslyMessaged: false,
          });
          setName((previous) => previous || `Follow-up to ${payload.sourceName}`);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setFollowUpError(error instanceof Error ? error.message : 'Could not load the follow-up audience.');
          }
        });
      return () => controller.abort();
    }

    try {
      const stored = sessionStorage.getItem('broadcast_lead_contacts');
      if (stored) {
        const leadContacts = JSON.parse(stored);
        if (Array.isArray(leadContacts) && leadContacts.length > 0) {
          sessionStorage.removeItem('broadcast_lead_contacts');
          setTimeout(() => {
            setAudience({
              type: 'paste',
              csvContacts: leadContacts,
            });
            setName(`Follow-up Campaign to Leads (${leadContacts.length})`);
            toast.success(`Loaded ${leadContacts.length} campaign leads into audience!`);
          }, 0);
        }
      }
    } catch {}
  }, [source, segment]);

  async function handleSend() {
    if (!template || submitting.current) return;
    submitting.current = true;

    try {
      if (source && segment && followUp && audience.csvContacts === followUp.contacts) {
        setCheckingFollowUp(true);
        const latest = await loadFollowUp(source, segment);
        setCheckingFollowUp(false);
        const eligible = new Set(latest.contacts.map(({ phone }) => phone));
        if (followUp.contacts.some(({ phone }) => !eligible.has(phone))) {
          throw new Error('The follow-up audience changed. Reload this campaign builder and review the audience before continuing.');
        }
      }

      const broadcastId = await createAndSendBroadcast({
        name,
        template,
        audience: {
          type: audience.type,
          tagIds: audience.tagIds,
          customField: audience.customField,
          csvContacts: audience.csvContacts,
          csvColumns: audience.csvColumns,
          applyTagIds: audience.applyTagIds,
          excludeTagIds: audience.excludeTagIds,
          excludeExistingContacts: audience.excludeExistingContacts,
          excludePreviouslyMessaged: audience.excludePreviouslyMessaged,
        },
        variables,
        headerMediaUrl,
        buttonParams,
        scheduledAt: scheduledAt || undefined,
      });
      router.push(`/broadcasts/${broadcastId}`);
    } catch (err) {
      // Previously swallowed with console.error — the wizard would
      // just no-op, leaving the user confused. Surface the reason.
      const message = err instanceof Error ? err.message : 'Broadcast failed';
      console.error('Broadcast failed:', err);
      toast.error(message);
    } finally {
      submitting.current = false;
      setCheckingFollowUp(false);
    }
  }

  /**
   * Writes a draft broadcast row — no recipients, no sending. The user
   * can revisit it via the list page to finish the flow later. We
   * don't persist the in-progress audience/variable config here
   * because the current schema doesn't carry it past `audience_filter`
   * and `template_variables`; those are enough for the user to
   * recognize the draft but not to exactly round-trip into the wizard.
   * A full resume-draft UX is a future polish.
   */
  async function handleSaveDraft() {
    if (!template || !name.trim()) {
      toast.error(t('toastGiveName'));
      return;
    }
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      toast.error(t('toastNotSignedIn'));
      return;
    }
    if (!accountId) {
      toast.error(t('toastNotLinked'));
      return;
    }

    const { error } = await supabase.from('broadcasts').insert({
      user_id: user.id,
      account_id: accountId,
      name: name.trim(),
      template_name: template.name,
      template_language: template.language ?? 'en_US',
      template_variables: variables,
      audience_filter: {
        type: audience.type,
        tagIds: audience.tagIds,
      },
      status: 'draft',
      total_recipients: 0,
      sent_count: 0,
      delivered_count: 0,
      read_count: 0,
      replied_count: 0,
      failed_count: 0,
    });

    if (error) {
      toast.error(t('toastFailedDraft', { error: error.message }));
      return;
    }
    toast.success(t('toastDraftSaved'));
    router.push('/broadcasts');
  }

  if (source && followUpError) return <FollowUpUnavailable message={followUpError} />;
  if (source && !followUp) return <p role="status" className="text-sm text-muted-foreground">Loading follow-up audience…</p>;
  if (followUp && followUp.contacts.length === 0) {
    return <FollowUpUnavailable message="No eligible recipients were found in this segment." />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">{t('title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('subtitle')}
        </p>
      </div>

      {followUp && segment && audience.csvContacts === followUp.contacts && (
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-4">
          <p className="text-sm font-medium">Follow-up to {followUp.sourceName}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {FOLLOW_UP_SEGMENTS[segment].label} · {followUp.contacts.length.toLocaleString()} recipients
            {followUp.excludedCount > 0 && ` · ${followUp.excludedCount.toLocaleString()} excluded from the do-not-contact list`}
          </p>
        </div>
      )}

      {/* Step Indicator */}
      <div className="flex items-center justify-between">
        {steps.map((step, index) => {
          const isActive = index === currentStep;
          const isCompleted = index < currentStep;

          return (
            <div key={step.key} className="flex flex-1 items-center">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium transition-all ${
                    isCompleted
                      ? 'bg-primary text-primary-foreground'
                      : isActive
                        ? 'border-2 border-primary bg-primary/10 text-primary'
                        : 'border border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {isCompleted ? <Check className="h-4 w-4" /> : index + 1}
                </div>
                <span
                  className={`hidden text-sm font-medium sm:block ${
                    isActive ? 'text-foreground' : isCompleted ? 'text-primary' : 'text-muted-foreground'
                  }`}
                >
                  {t(`steps.${step.label}`)}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div
                  className={`mx-3 h-px flex-1 ${
                    index < currentStep ? 'bg-primary' : 'bg-muted'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Step Content */}
      <div className="relative min-h-[400px]">
        <div
          className="transition-all duration-300 ease-in-out"
          style={{
            opacity: isProcessing ? 0.6 : 1,
            pointerEvents: isProcessing ? 'none' : 'auto',
          }}
        >
          {currentStep === 0 && (
            <Step1ChooseTemplate
              selectedTemplate={template}
              onSelect={setTemplate}
              onNext={() => setCurrentStep(1)}
              onBack={() => router.push('/broadcasts')}
            />
          )}
          {currentStep === 1 && (
            <Step2SelectAudience
              audience={audience}
              onUpdate={setAudience}
              template={template}
              onNext={() => setCurrentStep(2)}
              onBack={() => setCurrentStep(0)}
            />
          )}
          {currentStep === 2 && template && (
            <Step3Personalize
              template={template}
              audience={audience}
              variables={variables}
              onUpdate={setVariables}
              headerMediaUrl={headerMediaUrl}
              onHeaderMediaUrlChange={setHeaderMediaUrl}
              buttonParams={buttonParams}
              onButtonParamsChange={setButtonParams}
              onNext={() => setCurrentStep(3)}
              onBack={() => setCurrentStep(1)}
            />
          )}
          {currentStep === 3 && template && (
            <Step4ScheduleSend
              name={name}
              onNameChange={setName}
              template={template}
              audience={audience}
              onAudienceChange={setAudience}
              variables={variables}
              headerMediaUrl={headerMediaUrl}
              buttonParams={buttonParams}
              scheduledAt={scheduledAt}
              onScheduleChange={setScheduledAt}
              onSend={handleSend}
              onSaveDraft={handleSaveDraft}
              onBack={() => setCurrentStep(2)}
              isProcessing={isProcessing || checkingFollowUp}
              progress={progress}
            />
          )}
        </div>
      </div>
    </div>
  );
}
