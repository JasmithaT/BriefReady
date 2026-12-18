import React, { useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import type { Item } from "../../../shared/schema.ts";
import { HighlightedEvidenceText } from "./HighlightedEvidenceText.tsx";

interface ClientReplyPanelProps {
  isUpdating: boolean;
  error: string | null;
  lastReplyText: string | null;
  items: Item[];
  selectedItemId: string | null;
  onSelectItem: (id: string) => void;
  onSubmitReply: (replyText: string) => Promise<boolean>;
  lang?: string;
}

export const ClientReplyPanel: React.FC<ClientReplyPanelProps> = ({
  isUpdating,
  error,
  lastReplyText,
  items,
  selectedItemId,
  onSelectItem,
  onSubmitReply,
  lang,
}) => {
  const [replyText, setReplyText] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdating || replyText.trim().length < 2) return;
    const ok = await onSubmitReply(replyText.trim());
    if (ok) {
      setReplyText("");
    }
  };

  const replyConfirmedItems = items.filter(
    (item) => item.source === "client-reply" && item.status === "confirmed"
  );
  const replyUnclearItems = items.filter(
    (item) => item.source === "client-reply" && item.status === "unclear"
  );
  const remainingMissingCount = items.filter(
    (item) => item.status === "missing"
  ).length;

  return (
    <section
      aria-label="Incorporate client reply"
      className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">
          Incorporate Client Reply
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Paste what the client answered to promote quote-supported facts, keep
          vague answers marked unclear, and preserve your original request.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          rows={4}
          maxLength={4000}
          lang={lang}
          placeholder='e.g. "We need 5 pages: Home, Services, Team, Blog, Contact. Budget is $3,500 and we want to launch by June 15. I will provide copy and photos."'
          className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
        />

        {error && (
          <p className="text-xs font-medium text-red-700" aria-live="polite" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-400 tabular-nums" aria-live="polite">
            {isUpdating ? "Updating brief..." : `${replyText.length} / 4000 chars`}
          </span>
          <button
            type="submit"
            disabled={isUpdating || replyText.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            {isUpdating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isUpdating ? "Updating Brief..." : "Update Brief"}</span>
          </button>
        </div>
      </form>

      {lastReplyText && (
        <div className="pt-3 border-t border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              Latest Client Reply Evidence
            </span>
            <span className="text-slate-500 tabular-nums">
              {replyConfirmedItems.length} promoted · {replyUnclearItems.length}{" "}
              unclear · {remainingMissingCount} missing
            </span>
          </div>

          <HighlightedEvidenceText
            text={lastReplyText}
            items={items}
            sourceFilter="client-reply"
            selectedItemId={selectedItemId}
            onSelectItem={onSelectItem}
            lang={lang}
          />

          {(replyConfirmedItems.length > 0 || replyUnclearItems.length > 0) && (
            <ul className="space-y-1.5 text-xs">
              {replyConfirmedItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-2 text-slate-700"
                >
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-emerald-700 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-medium text-slate-900">
                      {item.title}
                    </strong>
                    {item.quote && (
                      <span className="ml-1.5 text-slate-500">
                        [{item.start ?? 0}..{item.end ?? item.quote.length}] "
                        {item.quote}"
                      </span>
                    )}
                  </span>
                </li>
              ))}
              {replyUnclearItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-2 text-slate-700"
                >
                  <AlertTriangle
                    className="h-3.5 w-3.5 text-amber-700 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-medium text-amber-900">
                      {item.title}
                    </strong>
                    {item.quote && (
                      <span className="ml-1.5 text-slate-500">
                        (Remains unclear: "{item.quote}")
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
