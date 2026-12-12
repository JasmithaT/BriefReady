import React, { useEffect, useState } from "react";
import { Check, Copy, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { Analysis, Item } from "../../../shared/schema.ts";
import {
  buildConfirmedBriefSections,
  formatDeliverablesChecklistText,
  formatDraftBriefMarkdown,
} from "../utils/briefFormatter.ts";

interface DraftBriefPanelProps {
  analysis: Analysis;
}

function renderConfirmedSection(title: string, items: Item[]) {
  return (
    <div className="py-3.5 first:pt-0 last:pb-0">
      <h4 className="text-xs font-semibold text-slate-500 mb-1.5">{title}</h4>
      {items.length === 0 ? (
        <p className="text-sm font-medium text-amber-800">To be confirmed</p>
      ) : (
        <ul className="space-y-1.5">
          {items.map((item) => (
            <li key={item.id} className="text-sm text-slate-900">
              <span className="font-medium">{item.title}</span>
              {item.quote && (
                <span className="ml-2 text-xs text-slate-500">
                  (Evidence: "{item.quote}")
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const DraftBriefPanel: React.FC<DraftBriefPanelProps> = ({
  analysis,
}) => {
  const sections = buildConfirmedBriefSections(analysis);

  const checklistBase = [
    ...sections.deliverables,
    ...sections.scopeAndFeatures,
  ];

  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [customDeliverables, setCustomDeliverables] = useState<string[]>([]);
  const [newDeliverable, setNewDeliverable] = useState("");
  const [editableMarkdown, setEditableMarkdown] = useState("");
  const [isMarkdownDirty, setIsMarkdownDirty] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedChecklist, setCopiedChecklist] = useState(false);

  useEffect(() => {
    if (!isMarkdownDirty) {
      setEditableMarkdown(
        formatDraftBriefMarkdown(analysis, customDeliverables)
      );
    }
  }, [analysis, customDeliverables, isMarkdownDirty]);

  const handleResetMarkdown = () => {
    setEditableMarkdown(formatDraftBriefMarkdown(analysis, customDeliverables));
    setIsMarkdownDirty(false);
  };

  const handleCopyBrief = async () => {
    await navigator.clipboard.writeText(editableMarkdown);
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 1800);
  };

  const handleCopyChecklist = async () => {
    const text = formatDeliverablesChecklistText(analysis, customDeliverables);
    await navigator.clipboard.writeText(text);
    setCopiedChecklist(true);
    setTimeout(() => setCopiedChecklist(false), 1800);
  };

  const handleAddDeliverable = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDeliverable.trim();
    if (!trimmed) return;
    setCustomDeliverables((prev) => [...prev, trimmed]);
    setNewDeliverable("");
  };

  return (
    <section aria-label="Confirmed draft brief and deliverables checklist" className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Verified Draft Brief — {sections.projectTypeLabel}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Built strictly from confirmed client statements. Unsettled items say "To be confirmed".
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyBrief}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedBrief ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedBrief ? "Brief Copied" : "Copy Brief"}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-200 mt-4">
          {renderConfirmedSection("Deliverables", sections.deliverables)}
          {renderConfirmedSection("Confirmed Scope & Features", sections.scopeAndFeatures)}
          {renderConfirmedSection("Existing Project Context", sections.existingContext)}
          {renderConfirmedSection("Timeline & Deadlines", sections.timeline)}
          {renderConfirmedSection("Budget", sections.budget)}
          {renderConfirmedSection("Responsibilities & Client Inputs", sections.responsibilities)}
          {renderConfirmedSection("Constraints & Style", sections.constraintsAndStyle)}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Deliverables Checklist
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Only confirmed deliverables and scope items appear here.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyChecklist}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedChecklist ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedChecklist ? "Checklist Copied" : "Copy Checklist"}</span>
          </button>
        </div>

        {checklistBase.length === 0 && customDeliverables.length === 0 ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-amber-800">
            Deliverables: To be confirmed
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
            {checklistBase.map((item) => {
              const checked = Boolean(checkedIds[item.id]);
              return (
                <li
                  key={item.id}
                  className="flex items-start gap-3 px-3.5 py-2.5 text-sm"
                >
                  <input
                    id={`chk-${item.id}`}
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setCheckedIds((prev) => ({
                        ...prev,
                        [item.id]: !prev[item.id],
                      }))
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-800 focus:ring-blue-700"
                  />
                  <label
                    htmlFor={`chk-${item.id}`}
                    className={`flex-1 cursor-pointer ${
                      checked ? "line-through text-slate-400" : "text-slate-800"
                    }`}
                  >
                    <span className="font-medium">{item.title}</span>
                    {item.quote && (
                      <span className="ml-2 text-xs text-slate-500">
                        — "{item.quote}"
                      </span>
                    )}
                  </label>
                </li>
              );
            })}
            {customDeliverables.map((text, idx) => (
              <li
                key={`custom-${idx}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm text-slate-800"
              >
                <span>{text}</span>
                <button
                  type="button"
                  onClick={() =>
                    setCustomDeliverables((prev) =>
                      prev.filter((_, i) => i !== idx)
                    )
                  }
                  aria-label={`Remove ${text}`}
                  className="p-1 text-slate-400 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAddDeliverable} className="flex gap-2">
          <input
            type="text"
            value={newDeliverable}
            onChange={(e) => setNewDeliverable(e.target.value)}
            placeholder="Add a confirmed deliverable you verified directly with the client..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Item</span>
          </button>
        </form>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Editable Brief Text (Markdown)
            </h3>
            <p className="text-xs text-slate-500">
              Edit wording directly before pasting into your proposal, Notion, or email.
            </p>
          </div>
          {isMarkdownDirty && (
            <button
              type="button"
              onClick={handleResetMarkdown}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Sync from Analysis</span>
            </button>
          )}
        </div>
        <textarea
          value={editableMarkdown}
          onChange={(e) => {
            setEditableMarkdown(e.target.value);
            setIsMarkdownDirty(true);
          }}
          rows={14}
          className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-800 focus:border-blue-700 focus:bg-white focus:outline-none"
        />
      </div>
    </section>
  );
};
