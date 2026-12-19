import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleHelp,
  Pencil,
  Trash2,
  Check,
  X,
} from "lucide-react";
import type { Conflict, Item, ItemStatus, Priority } from "../../../shared/schema.ts";
import {
  CATEGORY_LABELS,
  isItemInConflict,
  PRIORITY_LABELS,
} from "../utils/briefFormatter.ts";

interface EvidencePanelProps {
  items: Item[];
  conflicts?: Conflict[];
  selectedItemId: string | null;
  onSelectItem: (id: string | null) => void;
  onUpdateItem: (id: string, patch: Partial<Item>) => void;
  onDeleteItem: (id: string) => void;
  lang?: string;
}

export type FilterMode = "all" | ItemStatus | "in-conflict";

export interface EvidenceCounts {
  all: number;
  confirmed: number;
  unclear: number;
  missing: number;
  inConflict: number;
}

export function countEvidenceItems(
  items: Item[],
  conflicts?: Conflict[]
): EvidenceCounts {
  let confirmed = 0;
  let unclear = 0;
  let missing = 0;
  let inConflict = 0;

  for (const item of items) {
    if (item.status === "confirmed") {
      if (isItemInConflict(item, conflicts)) {
        inConflict += 1;
      } else {
        confirmed += 1;
      }
    } else if (item.status === "unclear") {
      unclear += 1;
    } else {
      missing += 1;
    }
  }

  return {
    all: items.length,
    confirmed,
    unclear,
    missing,
    inConflict,
  };
}

export function filterEvidenceItems(
  items: Item[],
  filter: FilterMode,
  conflicts?: Conflict[]
): Item[] {
  if (filter === "all") return items;
  if (filter === "in-conflict") {
    return items.filter(
      (i) => i.status === "confirmed" && isItemInConflict(i, conflicts)
    );
  }
  if (filter === "confirmed") {
    return items.filter(
      (i) => i.status === "confirmed" && !isItemInConflict(i, conflicts)
    );
  }
  return items.filter((i) => i.status === filter);
}

const STATUS_META: Record<
  ItemStatus,
  { label: string; textClass: string; icon: React.ReactNode }
> = {
  confirmed: {
    label: "Confirmed",
    textClass: "text-emerald-700",
    icon: <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />,
  },
  unclear: {
    label: "Unclear",
    textClass: "text-amber-700",
    icon: <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />,
  },
  missing: {
    label: "Missing",
    textClass: "text-red-700",
    icon: <CircleHelp className="h-4 w-4 text-red-700 shrink-0" aria-hidden="true" />,
  },
};

export const EvidencePanel: React.FC<EvidencePanelProps> = ({
  items,
  conflicts,
  selectedItemId,
  onSelectItem,
  onUpdateItem,
  onDeleteItem,
  lang,
}) => {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [draftQuestion, setDraftQuestion] = useState("");
  const [draftPriority, setDraftPriority] = useState<Priority>(2);

  const counts = countEvidenceItems(items, conflicts);
  const activeFilter: FilterMode =
    filter === "in-conflict" && counts.inConflict === 0 ? "all" : filter;

  const visibleItems = filterEvidenceItems(items, activeFilter, conflicts);

  const startEdit = (item: Item) => {
    setEditingId(item.id);
    setDraftTitle(item.title);
    setDraftNote(item.note ?? "");
    setDraftQuestion(item.question ?? "");
    setDraftPriority(item.priority ?? 2);
  };

  const saveEdit = (id: string) => {
    if (!draftTitle.trim()) return;
    onUpdateItem(id, {
      title: draftTitle.trim(),
      note: draftNote.trim() || undefined,
      question: draftQuestion.trim() || undefined,
      priority: draftPriority,
    });
    setEditingId(null);
  };

  return (
    <section aria-label="Evidence and gaps breakdown" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter items by verification status"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
        >
          {(["all", "confirmed", "unclear", "missing"] as FilterMode[]).map(
            (mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={activeFilter === mode}
                onClick={() => setFilter(mode)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  activeFilter === mode
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {mode === "all"
                  ? `All (${counts.all})`
                  : `${STATUS_META[mode as ItemStatus].label} (${counts[mode as ItemStatus]})`}
              </button>
            )
          )}
          {counts.inConflict > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={activeFilter === "in-conflict"}
              onClick={() => setFilter("in-conflict")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeFilter === "in-conflict"
                  ? "bg-orange-100 text-orange-900 shadow-sm"
                  : "text-orange-800 hover:text-orange-900"
              }`}
            >
              In conflict ({counts.inConflict})
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Confirmed and unclear items require exact client quotes.
        </p>
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            No items match the selected filter.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Switch tabs above to inspect other sections of the analysis.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {visibleItems.map((item) => {
            const meta = STATUS_META[item.status];
            const inConflict =
              item.status === "confirmed" && isItemInConflict(item, conflicts);
            const isSelected = selectedItemId === item.id;
            const isEditing = editingId === item.id;

            return (
              <div
                key={item.id}
                onClick={() => {
                  if (!isEditing) onSelectItem(item.id);
                }}
                className={`p-4 transition-colors ${
                  isSelected ? "bg-blue-50/50" : "hover:bg-slate-50/70"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${meta.textClass}`}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </span>
                      {inConflict && (
                        <span className="inline-flex items-center rounded border border-orange-300 bg-orange-50 px-1.5 py-0.5 text-[11px] font-semibold text-orange-800">
                          In conflict
                        </span>
                      )}
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-600 font-medium">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-500">
                        {item.source === "client-reply"
                          ? "Client reply"
                          : item.source === "ai"
                            ? "AI verified"
                            : "Rules"}
                      </span>
                      {item.status !== "confirmed" && item.priority && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-600 tabular-nums">
                            {PRIORITY_LABELS[item.priority]}
                          </span>
                        </>
                      )}
                    </div>

                    {isEditing ? (
                      <div
                        className="mt-2 space-y-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Item title
                          </label>
                          <input
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                          />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Reason / Note
                            </label>
                            <input
                              type="text"
                              value={draftNote}
                              onChange={(e) => setDraftNote(e.target.value)}
                              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                            />
                          </div>
                          {item.status !== "confirmed" && (
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Priority
                              </label>
                              <select
                                value={draftPriority}
                                onChange={(e) =>
                                  setDraftPriority(
                                    Number(e.target.value) as Priority
                                  )
                                }
                                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                              >
                                <option value={1}>1 — Must answer first</option>
                                <option value={2}>2 — Needed before quoting</option>
                                <option value={3}>3 — Can follow</option>
                              </select>
                            </div>
                          )}
                        </div>
                        {item.status !== "confirmed" && (
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Client question
                            </label>
                            <input
                              type="text"
                              value={draftQuestion}
                              onChange={(e) => setDraftQuestion(e.target.value)}
                              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                            />
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveEdit(item.id)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900 transition-colors"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {item.title}
                        </h3>

                        {item.quote ? (
                          <blockquote
                            lang={lang}
                            className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700 border border-slate-200/80"
                          >
                            <span className="font-mono text-[11px] text-slate-400 mr-2 tabular-nums">
                              [{item.start ?? 0}..{item.end ?? item.quote.length}]
                            </span>
                            <span className="italic">"{item.quote}"</span>
                          </blockquote>
                        ) : (
                          <p className="text-xs font-medium text-slate-500">
                            Brief status: To be confirmed
                          </p>
                        )}

                        {item.note && (
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {item.note}
                          </p>
                        )}

                        {item.status !== "confirmed" && item.question && (
                          <p className="text-xs text-slate-800">
                            <span className="font-medium text-slate-900">
                              Ask client:{" "}
                            </span>
                            {item.question}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label={`Edit ${item.title}`}
                        className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label={`Remove ${item.title}`}
                        className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
