import type { Metadata } from "next";
import Link from "next/link";
import { WhatsAppShareTools } from "@/components/integrations/whatsapp-share-tools";
import { ArrowUpRight, Download, KeyRound, Plug, Table2, Terminal } from "lucide-react";

export const metadata: Metadata = { title: "Integrations" };

const codexConfig = `[mcp_servers.b4u]
command = "node"
args = ["/absolute/path/to/b4u.chat/mcp-server/dist/index.js"]
env_vars = ["WACRM_BASE_URL", "WACRM_API_KEY", "WACRM_ENABLE_WRITES", "WACRM_ENABLE_BROADCASTS"]
`;

const workspaceIntegrations = [
  {
    title: "Google Sheets",
    description: "Connect Google Workspace and choose a sheet for your WhatsApp automations.",
    href: "/settings?tab=google",
    action: "Open Google Sheets settings",
    icon: Table2,
    color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  {
    title: "b4u.chat API",
    description: "Manage scoped API keys for your workspace. Use the API to connect your own tools and workflows.",
    href: "/settings?tab=api",
    action: "Open API key settings",
    icon: KeyRound,
    color: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
];

export default function IntegrationsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-6 sm:px-8 sm:py-10">
      <header className="rounded-3xl border border-violet-500/20 bg-violet-500/[0.08] p-6 sm:p-8">
        <Plug aria-hidden="true" className="mb-4 size-7 text-violet-600 dark:text-violet-300" />
        <h1 className="text-3xl font-semibold tracking-tight">Connect your tools</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
          Connect Google Sheets, manage workspace API keys, or connect Codex to your WhatsApp workspace.
        </p>
      </header>

      <section aria-labelledby="workspace-integrations">
        <h2 id="workspace-integrations" className="mb-3 text-lg font-semibold">Workspace integrations</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {workspaceIntegrations.map(({ title, description, href, action, icon: Icon, color }) => (
            <article key={href} className="flex flex-col items-start rounded-2xl border bg-card p-5">
              <span className={`mb-4 rounded-xl p-2.5 ${color}`}>
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <h3 className="font-semibold">{title}</h3>
              <p className="mb-5 mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
              <Link href={href} className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                {action}
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <WhatsAppShareTools />

      <section aria-labelledby="codex-mcp" className="rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-violet-500/10 p-2.5 text-violet-700 dark:text-violet-300">
            <Terminal aria-hidden="true" className="size-5" />
          </span>
          <h2 id="codex-mcp" className="text-lg font-semibold">Codex for WhatsApp</h2>
        </div>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Read incoming messages, reply, submit text templates to Meta, and send approved-template broadcasts from Codex.
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6">
          <li>Create a dedicated key in <Link href="/settings?tab=api" className="font-medium text-primary underline">API key settings</Link>. A workspace admin or owner can create a separate key for each client and grant the permissions needed for that client.</li>
          <li>For manual MCP setup with Node.js 20 or newer, run <code>npm ci --prefix mcp-server</code> and <code>npm run build --prefix mcp-server</code>.</li>
          <li>Set <code>WACRM_BASE_URL</code> to your b4u.chat instance URL and <code>WACRM_API_KEY</code> to the key in the environment that launches Codex. Set <code>WACRM_ENABLE_WRITES</code> and <code>WACRM_ENABLE_BROADCASTS</code> to <code>true</code> to enable those actions.</li>
          <li>Replace the placeholder path and add the configuration to Codex’s <code>config.toml</code>. Run <code>whoami</code> to confirm the workspace and key permissions.</li>
        </ol>
        <pre aria-label="Codex MCP configuration" className="mt-4 overflow-x-auto rounded-xl border bg-muted/60 p-4 text-xs leading-5"><code>{codexConfig}</code></pre>
        <a
          download="b4u-codex-mcp.toml"
          href={`data:application/toml;charset=utf-8,${encodeURIComponent(codexConfig)}`}
          className="mt-4 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Download aria-hidden="true" className="size-4" />
          Download Codex configuration template
        </a>
      </section>
    </div>
  );
}
