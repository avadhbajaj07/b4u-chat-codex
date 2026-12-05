import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowUpRight, FileText, MessageCircle, Send, ShieldCheck } from 'lucide-react'
import { B4uBrand } from '@/components/layout/b4u-brand'

const description = 'Connect your WhatsApp Business workspace to Codex. Read chats, draft replies, submit templates, and track broadcasts with b4u.chat.'

export const metadata: Metadata = {
  title: 'WhatsApp Business for Codex',
  description,
  alternates: { canonical: '/codex' },
  robots: { index: true, follow: true },
  openGraph: { title: 'WhatsApp Business for Codex', description, url: '/codex', type: 'website' },
}

const features = [
  { icon: MessageCircle, title: 'Read and reply', body: 'Summarize conversations, draft a reply, and review it before sending.' },
  { icon: FileText, title: 'Manage templates', body: 'Find approved templates or submit a new text template to Meta.' },
  { icon: Send, title: 'Send and track broadcasts', body: 'Review your audience, confirm the send, and check delivery results.' },
]

export default function CodexLanding() {
  return (
    <main className="min-h-dvh bg-[#f9f8fd] text-[#18142d]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-7">
        <Link href="/" aria-label="b4u.chat home"><B4uBrand /></Link>
        <Link href="/support" className="text-sm font-medium text-slate-600 hover:text-violet-700">Support</Link>
      </header>
      <div className="mx-auto max-w-6xl px-6 pb-16">
        <section className="grid items-center gap-10 py-12 lg:grid-cols-[1fr_0.9fr] lg:py-24">
          <div>
            <h1 className="max-w-xl text-5xl font-semibold leading-[1.03] tracking-tight sm:text-6xl">WhatsApp Business<br className="hidden sm:block" /> for Codex</h1>
            <p className="mt-6 max-w-md text-lg leading-8 text-slate-600">Read customer chats, reply, and run WhatsApp campaigns from your connected b4u.chat workspace.</p>
            <Link href="#setup" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-[#5744d2] px-5 py-3 font-semibold text-white hover:bg-violet-800">See how to connect <ArrowUpRight className="size-4" aria-hidden="true" /></Link>
          </div>
          <figure className="rounded-3xl bg-[#211744] p-5 text-white shadow-xl shadow-violet-950/10 sm:p-7">
            <figcaption className="flex items-center gap-2 border-b border-white/15 pb-4 text-sm font-semibold text-violet-100">
              <MessageCircle className="size-4" aria-hidden="true" /> Example with demo data
            </figcaption>
            <div className="mt-5 rounded-2xl bg-white/10 px-4 py-3 text-sm leading-6">Summarize my latest unread WhatsApp conversations.</div>
            <div className="mt-4 rounded-2xl bg-white p-5 text-[#201942]">
              <p className="font-semibold">Willow Yoga Studio</p>
              <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
                <li><strong className="text-slate-900">Amara</strong> asked for the studio address.</li>
                <li><strong className="text-slate-900">Noah</strong> wants to move a trial class to Friday.</li>
                <li><strong className="text-slate-900">Mia</strong> asked what to bring to her first class.</li>
              </ul>
            </div>
          </figure>
        </section>
        <section aria-label="What you can do" className="grid gap-4 sm:grid-cols-3">
          {features.map(({ icon: Icon, title, body }) => (
            <article key={title} className="rounded-2xl border border-violet-100 bg-white p-6">
              <Icon className="mb-4 size-5 text-violet-700" aria-hidden="true" />
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
            </article>
          ))}
        </section>
        <section id="setup" className="mt-14 scroll-mt-8 rounded-2xl border border-violet-100 bg-white p-7 sm:p-9">
          <div className="flex items-center gap-3"><ShieldCheck className="size-5 text-violet-700" aria-hidden="true" /><h2 className="text-2xl font-semibold">Connect your workspace</h2></div>
          <p className="mt-3 max-w-2xl leading-7 text-slate-600">The public directory listing is in preparation. If you already installed the b4u.chat plugin in Codex, choose <strong>Connect</strong>, sign in to b4u.chat, and approve the workspace shown. Then ask Codex to summarize your latest conversations.</p>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-violet-700">
            <Link href="/connect/codex" className="underline underline-offset-4">Manage existing connections</Link>
            <Link href="/privacy" className="underline underline-offset-4">Privacy policy</Link>
          </div>
        </section>
      </div>
    </main>
  )
}
