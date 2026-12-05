import type { Metadata } from 'next'
import Link from 'next/link'
import { B4uBrand } from '@/components/layout/b4u-brand'

export const metadata: Metadata = {
  title: 'Support',
  description: 'Get help connecting WhatsApp to Codex, managing access, or using b4u.chat.',
  alternates: { canonical: '/support' },
  robots: { index: true, follow: true },
}

export default function SupportPage() {
  return (
    <main className="min-h-dvh bg-[#f8f7fc] text-[#17132e]">
      <div className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
        <Link href="/" aria-label="b4u.chat home"><B4uBrand /></Link>
        <h1 className="mt-10 text-4xl font-semibold tracking-tight sm:text-5xl">How can we help?</h1>
        <p className="mt-4 max-w-xl text-lg text-slate-600">Get help connecting your workspace, sending a message, or understanding a broadcast status.</p>
        <div className="mt-10 space-y-8 rounded-2xl border border-violet-100 bg-white p-7 sm:p-9">
          <section>
            <h2 className="text-xl font-semibold">Connect or disconnect Codex</h2>
            <p className="mt-2 leading-7 text-slate-600">A workspace owner or admin can approve the connection. To remove access, sign in to b4u.chat and open Integrations, then Manage Codex connections.</p>
            <Link href="/codex" className="mt-3 inline-block font-medium text-violet-700 underline underline-offset-4">See the connection steps</Link>
          </section>
          <section className="border-t border-violet-100 pt-8">
            <h2 className="text-xl font-semibold">Contact support</h2>
            <p className="mt-2 leading-7 text-slate-600">Include your workspace name, the action you tried, and any error text. Leave out passwords, access tokens, and customer conversations.</p>
            <a href="mailto:support@b4u.chat" className="mt-3 inline-block font-medium text-violet-700 underline underline-offset-4">support@b4u.chat</a>
          </section>
        </div>
      </div>
    </main>
  )
}
