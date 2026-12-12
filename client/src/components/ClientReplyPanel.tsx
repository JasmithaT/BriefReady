import React, { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";

interface ClientReplyPanelProps {
  isUpdating: boolean;
  error: string | null;
  lastReplyText: string | null;
  onSubmitReply: (replyText: string) => Promise<void>;
}

export const ClientReplyPanel: React.FC<ClientReplyPanelProps> = ({
  isUpdating,
  error,
  lastReplyText,
  onSubmitReply,
}) => {
  const [replyText, setReplyText] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (replyText.trim().length < 2) return;
    await onSubmitReply(replyText.trim());
    setReplyText("");
  };

  return (
    <section
      aria-label="Incorporate client reply"
      className="rounded-lg border border-slate-200 bg-white p-4 space-y-3"
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">
          Incorporate Client Reply
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Paste what the client answered to promote confirmed details and clear resolved gaps.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder='e.g. "We need 5 pages: Home, Services, Team, Blog, Contact. Budget is $3,500 and we want to launch by June 15. I will provide copy and photos."'
          className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
        />

        {error && (
          <p className="text-xs font-medium text-red-700" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-400 tabular-nums">
            {replyText.length} / 4000 chars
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
        <div className="pt-2 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-500 mb-1">
            Last incorporated client reply:
          </p>
          <p className="rounded-md bg-slate-50 p-2.5 text-xs text-slate-700 whitespace-pre-wrap">
            {lastReplyText}
          </p>
        </div>
      )}
    </section>
  );
};
