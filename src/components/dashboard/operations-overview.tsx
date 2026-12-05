import Link from 'next/link';
import {
  ArrowRight, ArrowUpRight, BarChart3, CreditCard, FileText, Megaphone,
  MessageSquare, Radio, Workflow, Zap,
} from 'lucide-react';

const tasks = [
  { href: '/inbox', label: 'Team inbox', Icon: MessageSquare, color: 'bg-[#d9f7eb] text-[#0b634f] [html[data-mode=dark]_&]:bg-emerald-500/20 [html[data-mode=dark]_&]:text-emerald-200' },
  { href: '/flows', label: 'Flow builder', Icon: Workflow, color: 'bg-[#e8dcff] text-[#5b2da0] [html[data-mode=dark]_&]:bg-violet-500/20 [html[data-mode=dark]_&]:text-violet-200' },
  { href: '/automations', label: 'Automation rules', Icon: Zap, color: 'bg-[#ffebbf] text-[#81420e] [html[data-mode=dark]_&]:bg-amber-500/20 [html[data-mode=dark]_&]:text-amber-200' },
  { href: '/templates', label: 'Message templates', Icon: FileText, color: 'bg-[#dcecff] text-[#245497] [html[data-mode=dark]_&]:bg-blue-500/20 [html[data-mode=dark]_&]:text-blue-200' },
  { href: '/broadcasts/new', label: 'Campaign builder', Icon: Megaphone, color: 'bg-[#ffe0ee] text-[#92365e] [html[data-mode=dark]_&]:bg-pink-500/20 [html[data-mode=dark]_&]:text-pink-200' },
  { href: '/broadcasts', label: 'Campaign results', Icon: BarChart3, color: 'bg-[#eaf5bb] text-[#4c5f16] [html[data-mode=dark]_&]:bg-lime-500/20 [html[data-mode=dark]_&]:text-lime-200' },
];

export function OperationsOverview({ connected }: { connected: boolean | null }) {
  return (
    <section
      aria-labelledby="operations-title"
      className="relative isolate overflow-hidden rounded-3xl border border-[#503879] bg-[#2d1850] text-white shadow-[0_12px_34px_-24px_#4a247b]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_68%_120%,#b44f81_0%,transparent_47%),radial-gradient(ellipse_at_85%_0%,#6641b3_0%,transparent_68%)]"
      />
      <div aria-hidden="true" className="pointer-events-none absolute -right-28 -top-56 -z-10 hidden size-[37rem] rotate-[-21deg] rounded-full border border-white/20 sm:block lg:right-4">
        <div className="absolute inset-10 rounded-full border border-white/20" />
        <div className="absolute inset-20 rounded-full border border-white/25" />
        <div className="absolute inset-32 rounded-full border border-white/20" />
        <span className="absolute bottom-[17%] left-[16%] size-3 rounded-full bg-[#dcf885] shadow-[0_0_25px_#dcf885]" />
        <span className="absolute right-[15%] bottom-[18%] size-2 rounded-full bg-[#ffc7e4]" />
      </div>

      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-end lg:p-8">
        <div>
          <h2 id="operations-title" className="max-w-xl text-3xl leading-tight font-semibold tracking-tight sm:text-5xl">
            WhatsApp operations
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[#eee0ff] sm:text-base">
            Manage conversations, build customer flows, and track campaign delivery.
          </p>
        </div>
        <div className="divide-y divide-white/15 rounded-2xl border border-white/20 bg-[#241237]/85 px-3 sm:px-4">
          <Link href="/settings?tab=whatsapp" className="flex items-center gap-3 rounded-lg py-3 leading-snug hover:text-[#dcf885] focus-visible:outline-2">
            <Radio aria-hidden="true" className="size-5 shrink-0 text-[#dcf885]" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">WhatsApp connection</span>
              <span className="mt-0.5 block text-xs text-[#e9dff9]">
                {connected === null ? 'Checking connection' : connected ? 'Connected' : 'Connection needs attention'}
              </span>
            </span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
          <Link href="/settings?tab=billing" className="flex items-center gap-3 rounded-lg py-3 leading-snug hover:text-[#dcf885] focus-visible:outline-2">
            <CreditCard aria-hidden="true" className="size-5 shrink-0 text-[#efb5ff]" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">WhatsApp billing</span>
              <span className="mt-0.5 block text-xs text-[#e9dff9]">Add or verify your card in Meta</span>
            </span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </div>
      </div>
    </section>
  );
}

export function OperationsShortcuts() {
  return (
    <nav aria-label="WhatsApp shortcuts" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {tasks.map(({ href, label, Icon, color }) => (
        <Link key={href} href={href} className="group flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-card p-2.5 transition-colors hover:border-primary/35 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary">
          <span className={`grid size-8 shrink-0 place-items-center rounded-[11px] ${color}`}>
            <Icon aria-hidden="true" className="size-4" />
          </span>
          <span className="flex-1 text-xs leading-snug font-semibold text-foreground">{label}</span>
          <ArrowUpRight aria-hidden="true" className="hidden size-3 shrink-0 text-muted-foreground group-hover:text-primary 2xl:block" />
        </Link>
      ))}
    </nav>
  );
}
