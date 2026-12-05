import Link from 'next/link';
import { ArrowUpRight, CreditCard, FileText, PlugZap } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';

const META_BILLING_URL = 'https://business.facebook.com/latest/billing_hub/payment_methods/';

export function WhatsAppBilling() {
  return (
    <section aria-labelledby="whatsapp-billing" className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="bg-[#16253b] px-5 py-6 text-white sm:px-7">
        <div className="mb-4 grid size-10 place-items-center rounded-xl bg-teal-300/15 text-teal-200">
          <CreditCard aria-hidden="true" className="size-5" />
        </div>
        <h2 id="whatsapp-billing" className="text-2xl font-semibold tracking-tight">
          WhatsApp billing
        </h2>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-slate-200">
          Add your company credit card to your WhatsApp Business Account in Meta.
          Meta bills messaging usage in the currency of that billing account.
        </p>
      </div>

      <div className="divide-y divide-border px-5 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3 py-5">
          <div className="flex items-start gap-3">
            <PlugZap aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
            <div>
              <h3 className="font-medium">Connect your WhatsApp number</h3>
              <p className="mt-1 text-sm text-muted-foreground">Use the WhatsApp Business Account your company owns.</p>
            </div>
          </div>
          <Link href="/settings?tab=whatsapp" className={buttonVariants({ variant: 'outline' })}>
            WhatsApp connection
          </Link>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 py-5">
          <div className="flex items-start gap-3">
            <CreditCard aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
            <div>
              <h3 className="font-medium">Add or verify your card in Meta</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Select the matching WhatsApp Business Account in Meta Billing before running paid automations.
              </p>
            </div>
          </div>
          <a href={META_BILLING_URL} target="_blank" rel="noreferrer" className={buttonVariants()}>
            Open Meta Billing <ArrowUpRight aria-hidden="true" />
          </a>
        </div>
        <div className="flex items-start gap-3 py-5">
          <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h3 className="font-medium">Review usage and invoices</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Meta Billing shows your payment method, billing currency, and invoices.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
