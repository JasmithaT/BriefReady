import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, Pencil, X } from "lucide-react";
import { translateQuestionToClientLanguage } from "../../../shared/language.ts";
import { deduplicateClientQuestions } from "../../../shared/questionDeduplicator.ts";
import type {
  DetectedLanguage,
  Item,
  Priority,
  ProjectType,
} from "../../../shared/schema.ts";
import {
  CATEGORY_LABELS,
  COPY_FAILED_MESSAGE,
  copyTextToClipboard,
  formatClientQuestionsEmail,
} from "../utils/briefFormatter.ts";

export interface QuestionsExportState {
  askInClientLanguage: boolean;
  selectedIds: Set<string>;
  editedQuestions: Record<string, string>;
}

interface QuestionsPanelProps {
  items: Item[];
  projectType?: ProjectType;
  language?: DetectedLanguage;
  onUpdateItem: (id: string, patch: Partial<Item>) => void;
  onExportStateChange?: (state: QuestionsExportState) => void;
}

const PRIORITY_GROUPS: Array<{
  priority: Priority;
  heading: string;
  description: string;
}> = [
  {
    priority: 1,
    heading: "P1 — Must answer first",
    description:
      "Core scope, timeline, and budget blockers needed before estimating.",
  },
  {
    priority: 2,
    heading: "P2 — Needed before quoting",
    description:
      "Clarifications that prevent mid-project revisions or surprises.",
  },
  {
    priority: 3,
    heading: "P3 — Can follow",
    description:
      "Additional details you can settle during onboarding or kickoff.",
  },
];

export const QuestionsPanel: React.FC<QuestionsPanelProps> = ({
  items,
  projectType,
  language = "en",
  onUpdateItem,
  onExportStateChange,
}) => {
  const canTranslate = language === "ta" || language === "hi";
  const [askInClientLanguage, setAskInClientLanguage] = useState(false);

  const rawQuestionCount = useMemo(
    () =>
      items.filter(
        (i) =>
          (i.status === "unclear" || i.status === "missing") &&
          Boolean(i.question?.trim())
      ).length,
    [items]
  );

  const deduplicatedQuestions = useMemo(
    () => deduplicateClientQuestions(items, projectType),
    [items, projectType]
  );

  const combinedSavedCount = rawQuestionCount - deduplicatedQuestions.length;

  const [editedQuestions, setEditedQuestions] = useState<Record<string, string>>(
    {}
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(deduplicatedQuestions.map((q) => q.id))
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftQuestion, setDraftQuestion] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedSingleId, setCopiedSingleId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedIds(new Set(deduplicatedQuestions.map((q) => q.id)));
  }, [deduplicatedQuestions]);

  useEffect(() => {
    if (!canTranslate) {
      setAskInClientLanguage(false);
    }
  }, [canTranslate]);

  useEffect(() => {
    onExportStateChange?.({
      askInClientLanguage: canTranslate && askInClientLanguage,
      selectedIds,
      editedQuestions,
    });
  }, [
    canTranslate,
    askInClientLanguage,
    selectedIds,
    editedQuestions,
    onExportStateChange,
  ]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleCopyEmail = async () => {
    setCopyError(null);
    const email = formatClientQuestionsEmail(
      deduplicatedQuestions,
      selectedIds,
      projectType,
      editedQuestions,
      canTranslate && askInClientLanguage ? language : "en"
    );
    const ok = await copyTextToClipboard(email);
    if (!ok) {
      setCopyError(COPY_FAILED_MESSAGE);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopySingleQuestion = async (
    id: string,
    englishText: string,
    translatedText: string | null
  ) => {
    setCopyError(null);
    const text = translatedText ? `${englishText}\n${translatedText}` : englishText;
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      setCopyError(COPY_FAILED_MESSAGE);
      return;
    }
    setCopiedSingleId(id);
    setTimeout(() => setCopiedSingleId((curr) => (curr === id ? null : curr)), 1800);
  };

  const startEdit = (id: string, currentText: string) => {
    setEditingId(id);
    setDraftQuestion(currentText);
  };

  const saveEdit = (id: string, primaryItemId: string) => {
    const trimmed = draftQuestion.trim();
    if (!trimmed) return;
    setEditedQuestions((prev) => ({ ...prev, [id]: trimmed }));
    onUpdateItem(primaryItemId, { question: trimmed });
    setEditingId(null);
  };

  if (deduplicatedQuestions.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">
          No open client questions
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Every checked item is confirmed. You are ready to finalize the scope.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Prioritised client questions" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Client Clarification Message
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {selectedIds.size} of {deduplicatedQuestions.length} questions selected to send
            {combinedSavedCount > 0
              ? ` · ${combinedSavedCount} duplicate${combinedSavedCount === 1 ? "" : "s"} combined`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {canTranslate && (
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={askInClientLanguage}
                onChange={(e) => setAskInClientLanguage(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-800 focus:ring-blue-700"
              />
              <span>Ask in client&apos;s language</span>
            </label>
          )}
          <button
            type="button"
            onClick={handleCopyEmail}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? "Questions Copied" : "Copy All Questions"}</span>
          </button>
        </div>
      </div>

      {copyError && (
        <p className="text-xs font-medium text-red-700" aria-live="polite" role="alert">
          {copyError}
        </p>
      )}

      {PRIORITY_GROUPS.map((group) => {
        const groupItems = deduplicatedQuestions.filter(
          (q) => q.priority === group.priority
        );
        if (groupItems.length === 0) return null;

        return (
          <div
            key={group.priority}
            className="rounded-lg border border-slate-200 bg-white overflow-hidden"
          >
            <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <h4 className="text-sm font-semibold text-slate-900">
                {group.heading}
              </h4>
              <p className="text-xs text-slate-500">{group.description}</p>
            </div>
            <div className="divide-y divide-slate-200">
              {groupItems.map((q) => {
                const isSelected = selectedIds.has(q.id);
                const isEditing = editingId === q.id;
                const displayQuestion = editedQuestions[q.id] || q.question;
                const translatedQuestion =
                  canTranslate && askInClientLanguage
                    ? translateQuestionToClientLanguage(q, language)
                    : null;

                return (
                  <div key={q.id} className="flex items-start gap-3 p-4">
                    <input
                      id={`q-sel-${q.id}`}
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(q.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-800 focus:ring-blue-700"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span
                          className={`font-semibold ${
                            q.status === "unclear"
                              ? "text-amber-700"
                              : "text-red-700"
                          }`}
                        >
                          {q.statuses.length > 1
                            ? "Unclear & missing"
                            : q.status === "unclear"
                              ? "Unclear term"
                              : "Missing detail"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[q.category]}</span>
                        {q.mergedCount > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Combined {q.mergedCount} similar questions
                            </span>
                          </>
                        )}
                        {q.quotes.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {q.quotes.length === 1 ? "Quote" : "Quotes"}:{" "}
                              {q.quotes.map((qt) => `"${qt}"`).join(", ")}
                            </span>
                          </>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={draftQuestion}
                            onChange={(e) => setDraftQuestion(e.target.value)}
                            className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => saveEdit(q.id, q.primaryItemId)}
                              className="inline-flex items-center gap-1 rounded-md bg-blue-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-900"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                              <span>Cancel</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label
                          htmlFor={`q-sel-${q.id}`}
                          className="block cursor-pointer space-y-1"
                        >
                          <span className="block text-sm font-medium text-slate-900">
                            {displayQuestion}
                          </span>
                          {translatedQuestion && (
                            <span
                              lang={language}
                              className="block text-xs text-slate-600 leading-relaxed"
                            >
                              {translatedQuestion}
                            </span>
                          )}
                        </label>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopySingleQuestion(
                              q.id,
                              displayQuestion,
                              translatedQuestion
                            )
                          }
                          aria-label={`Copy question for ${q.title}`}
                          title="Copy question"
                          className="inline-flex items-center gap-1 rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                        >
                          {copiedSingleId === q.id ? (
                            <Check
                              className="h-3.5 w-3.5 text-emerald-700"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(q.id, displayQuestion)}
                          aria-label={`Edit question for ${q.title}`}
                          title="Edit question"
                          className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
};
