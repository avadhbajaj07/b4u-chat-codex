"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function AiTemplateDraft({ category, language, onApply }: {
  category: "Marketing" | "Utility";
  language: string;
  onApply: (draft: string) => void;
}) {
  const [brief, setBrief] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    setError("");
    setDraft("");
    try {
      const response = await fetch("/api/ai/template-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief, category, language }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Could not generate a draft.");
        return;
      }
      setDraft(data.draft);
    } catch {
      setError("Could not generate a draft. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-xl border bg-muted/30 p-3">
      <summary className="cursor-pointer text-sm font-medium">Draft template with AI</summary>
      <div className="mt-3 space-y-2">
        <Label htmlFor="ai-template-brief">What should the message say?</Label>
        <Textarea id="ai-template-brief" value={brief} disabled={busy} maxLength={1000} rows={2} onChange={(event) => setBrief(event.target.value)} placeholder="Remind a customer about their upcoming appointment and offer help rescheduling." />
        <Button type="button" variant="outline" size="sm" disabled={!brief.trim() || busy} onClick={generate}>
          <Sparkles aria-hidden="true" />{busy ? "Drafting…" : "Generate draft"}
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {draft && (
          <>
            <p className="whitespace-pre-wrap rounded-md border bg-background p-3 text-sm">{draft}</p>
            <Button type="button" size="sm" onClick={() => { onApply(draft); setDraft(""); }}>Replace body with draft</Button>
          </>
        )}
      </div>
    </details>
  );
}
