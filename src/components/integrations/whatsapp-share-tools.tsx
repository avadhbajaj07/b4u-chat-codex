"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Copy, Download, ExternalLink, QrCode } from "lucide-react";
import { toast } from "sonner";

function widgetMarkup(url: string, label: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.textContent = label;
  anchor.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:1000;background:#146947;color:#fff;padding:12px 18px;border-radius:999px;font:600 16px system-ui,sans-serif;text-decoration:none";
  return anchor.outerHTML;
}

export function WhatsAppShareTools() {
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [label, setLabel] = useState("Chat on WhatsApp");
  const [result, setResult] = useState<{ url: string; qr: string; widget: string; label: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = phone.trim().replace(/[\s()+-]/g, "");
    if (!/^[1-9][0-9]{6,14}$/.test(number)) {
      setError("Enter a phone number with its country code, such as +91 98765 43210.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const url = new URL(`https://wa.me/${number}`);
      if (message.trim()) url.searchParams.set("text", message.trim());
      const { toDataURL } = await import("qrcode");
      const qr = await toDataURL(url.href, { width: 320, margin: 4 });
      const buttonLabel = label.trim() || "Chat on WhatsApp";
      setResult({ url: url.href, qr, widget: widgetMarkup(url.href, buttonLabel), label: buttonLabel });
    } catch {
      setError("Could not generate the QR code. Try a shorter message.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, description: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${description} copied`);
    } catch {
      toast.error("Copy is unavailable. Select the text and copy it manually.");
    }
  }

  return (
    <section id="whatsapp-sharing" aria-labelledby="whatsapp-sharing-title" className="rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id="whatsapp-sharing-title" className="text-lg font-semibold">WhatsApp links, QR codes and website widget</h2>
      <p className="mt-2 text-sm text-muted-foreground">Create a shareable chat link and a button you can embed on your website.</p>
      <form onSubmit={generate} className="mt-4 space-y-4" onChange={() => { setResult(undefined); setError(""); }}>
        <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="share-phone">WhatsApp business number</Label>
            <Input id="share-phone" value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" required maxLength={32} placeholder="+91 98765 43210" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="share-label">Website button label</Label>
            <Input id="share-label" value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="share-message">Prefilled message (optional)</Label>
            <Textarea id="share-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={300} rows={2} />
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}><QrCode aria-hidden="true" />{busy ? "Generating…" : "Generate link, QR and widget"}</Button>
      </form>
      {result && (
        <div className="mt-5 grid gap-5 rounded-xl border p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0 space-y-3">
            <Label htmlFor="share-link">Chat link</Label>
            <Input id="share-link" readOnly value={result.url} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => copy(result.url, "Link")}><Copy aria-hidden="true" />Copy link</Button>
              <a href={result.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">{result.label}<ExternalLink aria-hidden="true" className="size-4" /></a>
            </div>
            <Label htmlFor="share-widget">Website HTML</Label>
            <Textarea id="share-widget" readOnly value={result.widget} rows={3} className="font-mono text-xs" />
            <Button type="button" variant="outline" onClick={() => copy(result.widget, "Website HTML")}><Copy aria-hidden="true" />Copy website HTML</Button>
          </div>
          <div className="flex flex-col items-start gap-2">
            {/* A generated data URL needs no image optimization. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={result.qr} width={144} height={144} alt="QR code for the WhatsApp chat link" className="rounded-lg" />
            <a href={result.qr} download="whatsapp-chat-qr.png" className="inline-flex items-center gap-2 text-sm text-primary underline"><Download aria-hidden="true" className="size-4" />Download QR</a>
          </div>
        </div>
      )}
    </section>
  );
}
