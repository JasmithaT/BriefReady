import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, Pencil, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import type { Analysis } from "../../../shared/schema.ts";
import {
  buildConfirmedBriefSections,
  buildEditableBriefFields,
  computeChecklistProgress,
  COPY_FAILED_MESSAGE,
  copyTextToClipboard,
  type EditableBriefFields,
  formatDeliverablesChecklistText,
  formatEditableBriefMarkdown,
  getStandardDeliverablesToAgree,
} from "../utils/briefFormatter.ts";

interface DraftBriefPanelProps {
  analysis: Analysis;
  originalText: string;
  onBriefTextChange?: (markdown: string) => void;
  onBriefCustomizedChange?: (isCustomized: boolean) => void;
  onCustomDeliverablesChange?: (customDeliverables: string[]) => void;
  lang?: string;
}

const SECTION_CONFIG: Array<{
  key: keyof EditableBriefFields;
  label: string;
  placeholder: string;
  rows: number;
}> = [
  {
    key: "overview",
    label: "Project Overview",
    placeholder: "Brief overview based strictly on confirmed details...",
    rows: 2,
  },
  {
    key: "pagesAndDeliverables",
    label: "Pages & Deliverables",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "confirmedScope",
    label: "Confirmed Scope",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "requiredFeatures",
    label: "Required Features",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "existingContext",
    label: "Existing Project Context",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "contentResponsibilities",
    label: "Content Responsibilities",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "constraintsAndExclusions",
    label: "Constraints & Exclusions",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "deadline",
    label: "Deadline",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "budget",
    label: "Budget",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "definitionOfDone",
    label: "Definition of Done",
    placeholder: "To be confirmed",
    rows: 2,
  },
  {
    key: "notes",
    label: "Notes",
    placeholder: "Optional session notes (does not alter original client evidence)...",
    rows: 2,
  },
];

export const DraftBriefPanel: React.FC<DraftBriefPanelProps> = ({
  analysis,
  originalText,
  onBriefTextChange,
  onBriefCustomizedChange,
  onCustomDeliverablesChange,
  lang,
}) => {
  const sections = buildConfirmedBriefSections(analysis);
  const defaultFields = useMemo(
    () => buildEditableBriefFields(analysis),
    [analysis]
  );

  const checklistBase = useMemo(
    () => [...sections.deliverables, ...sections.scopeAndFeatures],
    [sections.deliverables, sections.scopeAndFeatures]
  );

  const standardDeliverables = useMemo(
    () => getStandardDeliverablesToAgree(analysis.projectType),
    [analysis.projectType]
  );

  const [savedFields, setSavedFields] =
    useState<EditableBriefFields>(defaultFields);
  const [draftFields, setDraftFields] =
    useState<EditableBriefFields>(defaultFields);
  const [isEditingAll, setIsEditingAll] = useState(false);
  const [editingSection, setEditingSection] = useState<
    keyof EditableBriefFields | null
  >(null);
  const [hasCustomSectionEdits, setHasCustomSectionEdits] = useState(false);

  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [customDeliverables, setCustomDeliverables] = useState<string[]>([]);
  const [newDeliverable, setNewDeliverable] = useState("");
  const [editableMarkdown, setEditableMarkdown] = useState("");
  const [isMarkdownDirty, setIsMarkdownDirty] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedChecklist, setCopiedChecklist] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [justSavedBrief, setJustSavedBrief] = useState(false);

  // Sync only when underlying verified analysis changes (new request or client reply),
  // never overwriting saved section edits during editing/saving.
  useEffect(() => {
    setSavedFields(defaultFields);
    setDraftFields(defaultFields);
    setHasCustomSectionEdits(false);
    setIsEditingAll(false);
    setEditingSection(null);
    setIsMarkdownDirty(false);
  }, [defaultFields]);

  const activeFields = useMemo(
    () => (isEditingAll || editingSection !== null ? draftFields : savedFields),
    [isEditingAll, editingSection, draftFields, savedFields]
  );

  const activeMarkdown = useMemo(() => {
    if (isMarkdownDirty) {
      return editableMarkdown;
    }
    return formatEditableBriefMarkdown(
      analysis,
      activeFields,
      customDeliverables,
      originalText
    );
  }, [
    isMarkdownDirty,
    editableMarkdown,
    analysis,
    activeFields,
    customDeliverables,
    originalText,
  ]);

  useEffect(() => {
    if (!isMarkdownDirty) {
      setEditableMarkdown(
        formatEditableBriefMarkdown(
          analysis,
          activeFields,
          customDeliverables,
          originalText
        )
      );
    }
  }, [analysis, activeFields, customDeliverables, originalText, isMarkdownDirty]);

  useEffect(() => {
    onBriefTextChange?.(activeMarkdown);
  }, [activeMarkdown, onBriefTextChange]);

  useEffect(() => {
    onBriefCustomizedChange?.(hasCustomSectionEdits || isMarkdownDirty);
  }, [hasCustomSectionEdits, isMarkdownDirty, onBriefCustomizedChange]);

  useEffect(() => {
    onCustomDeliverablesChange?.(customDeliverables);
  }, [customDeliverables, onCustomDeliverablesChange]);

  const allChecklistIds = useMemo(
    () => [
      ...checklistBase.map((item) => item.id),
      ...customDeliverables.map((_, idx) => `custom-${idx}`),
    ],
    [checklistBase, customDeliverables]
  );

  const progress = useMemo(
    () => computeChecklistProgress(allChecklistIds, checkedIds),
    [allChecklistIds, checkedIds]
  );

  const handleSaveAllSections = () => {
    setSavedFields(draftFields);
    setHasCustomSectionEdits(true);
    setIsEditingAll(false);
    setEditingSection(null);
    setIsMarkdownDirty(false);
    setJustSavedBrief(true);
    setTimeout(() => setJustSavedBrief(false), 1800);
  };

  const handleSaveSingleSection = () => {
    setSavedFields(draftFields);
    setHasCustomSectionEdits(true);
    setEditingSection(null);
    setIsMarkdownDirty(false);
    setJustSavedBrief(true);
    setTimeout(() => setJustSavedBrief(false), 1800);
  };

  const handleResetChanges = () => {
    setSavedFields(defaultFields);
    setDraftFields(defaultFields);
    setHasCustomSectionEdits(false);
    setIsEditingAll(false);
    setEditingSection(null);
    setIsMarkdownDirty(false);
    setEditableMarkdown(
      formatEditableBriefMarkdown(
        analysis,
        defaultFields,
        customDeliverables,
        originalText
      )
    );
  };

  const handleResetMarkdown = () => {
    setEditableMarkdown(
      formatEditableBriefMarkdown(
        analysis,
        activeFields,
        customDeliverables,
        originalText
      )
    );
    setIsMarkdownDirty(false);
  };

  const handleCopyBrief = async () => {
    setCopyError(null);
    const ok = await copyTextToClipboard(activeMarkdown);
    if (!ok) {
      setCopyError(COPY_FAILED_MESSAGE);
      return;
    }
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 1800);
  };

  const handleCopyChecklist = async () => {
    setCopyError(null);
    const text = formatDeliverablesChecklistText(analysis, customDeliverables);
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      setCopyError(COPY_FAILED_MESSAGE);
      return;
    }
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

  const handleRemoveCustomTask = (idx: number) => {
    setCustomDeliverables((prev) => prev.filter((_, i) => i !== idx));
    setCheckedIds((prev) => {
      const next = { ...prev };
      delete next[`custom-${idx}`];
      return next;
    });
  };

  return (
    <section
      aria-label="Confirmed draft brief and deliverables checklist"
      className="space-y-6"
    >
      {/* Structured Editable Brief Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Verified Draft Brief — {sections.projectTypeLabel}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Generated strictly from verified evidence. Editing brief sections
              does not alter the original request or evidence quotes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(hasCustomSectionEdits || isMarkdownDirty) && (
              <button
                type="button"
                onClick={handleResetChanges}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Changes</span>
              </button>
            )}

            {isEditingAll ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDraftFields(savedFields);
                    setIsEditingAll(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveAllSections}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save Changes</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftFields(savedFields);
                  setIsEditingAll(true);
                  setEditingSection(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit Brief</span>
              </button>
            )}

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
        </div>

        {copyError && (
          <p className="mt-3 text-xs font-medium text-red-700" aria-live="polite" role="alert">
            {copyError}
          </p>
        )}

        {justSavedBrief && (
          <p className="mt-3 text-xs font-medium text-emerald-700" aria-live="polite">
            Brief edits saved for this session. Original client quotes remain untouched.
          </p>
        )}

        <div className="divide-y divide-slate-200 mt-4">
          {SECTION_CONFIG.filter((sec) => {
            if (sec.key !== "constraintsAndExclusions") return true;
            return (
              isEditingAll ||
              editingSection === sec.key ||
              savedFields.constraintsAndExclusions.trim().length > 0
            );
          }).map((sec) => {
            const value = savedFields[sec.key];
            const isSectionEditing = isEditingAll || editingSection === sec.key;
            const isUnconfirmed =
              !value.trim() || value.trim().toLowerCase() === "to be confirmed";

            return (
              <div key={sec.key} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <h4 className="text-xs font-semibold text-slate-600">
                    {sec.label}
                  </h4>
                  {!isEditingAll && editingSection !== sec.key && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftFields(savedFields);
                        setEditingSection(sec.key);
                      }}
                      aria-label={`Edit ${sec.label}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>

                {isSectionEditing ? (
                  <div className="space-y-2">
                    <textarea
                      aria-label={sec.label}
                      value={draftFields[sec.key]}
                      onChange={(e) =>
                        setDraftFields((prev) => ({
                          ...prev,
                          [sec.key]: e.target.value,
                        }))
                      }
                      rows={sec.rows}
                      placeholder={sec.placeholder}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
                    />
                    {!isEditingAll && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveSingleSection}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftFields(savedFields);
                            setEditingSection(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                          <span>Cancel</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : isUnconfirmed ? (
                  <p className="text-sm font-medium text-amber-800">
                    {sec.key === "notes"
                      ? "No session notes added."
                      : "To be confirmed"}
                  </p>
                ) : (
                  <div className="space-y-1">
                    {value
                      .split(/\n+/)
                      .map((line) => line.trim())
                      .filter(Boolean)
                      .map((line, i) => (
                        <p
                          key={i}
                          className="text-sm text-slate-900 leading-relaxed"
                        >
                          {line}
                        </p>
                      ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* Final Section: Original Client Request (verbatim as pasted) */}
          <div className="py-3.5 last:pb-0">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h4 className="text-xs font-semibold text-slate-600">
                Original Client Request
              </h4>
            </div>
            <div
              lang={lang}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed"
            >
              {originalText.length > 0 ? originalText : "To be confirmed"}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Deliverables Checklist with Completion Tracking */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Deliverables Checklist
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {progress.total === 0
                ? "Generated strictly from confirmed deliverables and scope items."
                : `${progress.completed} of ${progress.total} confirmed tasks completed · ${progress.percentage}%`}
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

        {/* Task Completion Progress Bar */}
        {progress.total > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span>Completion progress</span>
              <span className="font-semibold text-slate-900">
                {progress.percentage}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={progress.percentage}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Deliverables completion progress"
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
            >
              <div
                className="h-full rounded-full bg-blue-800 transition-all duration-200"
                style={{ width: `${progress.percentage}%` }}
              />
            </div>
          </div>
        )}

        {checklistBase.length === 0 && customDeliverables.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-amber-800">
            Deliverables: To be confirmed
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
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
            {customDeliverables.map((text, idx) => {
              const customKey = `custom-${idx}`;
              const checked = Boolean(checkedIds[customKey]);
              return (
                <li
                  key={customKey}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <input
                      id={`chk-${customKey}`}
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCheckedIds((prev) => ({
                          ...prev,
                          [customKey]: !prev[customKey],
                        }))
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-800 focus:ring-blue-700"
                    />
                    <label
                      htmlFor={`chk-${customKey}`}
                      className={`flex-1 cursor-pointer ${
                        checked
                          ? "line-through text-slate-400"
                          : "text-slate-800"
                      }`}
                    >
                      {text}
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomTask(idx)}
                    aria-label={`Remove ${text}`}
                    className="p-1.5 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <form onSubmit={handleAddDeliverable} className="flex flex-wrap sm:flex-nowrap gap-2">
          <input
            type="text"
            value={newDeliverable}
            onChange={(e) => setNewDeliverable(e.target.value)}
            placeholder="Add a custom confirmed task you verified with the client..."
            className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Task</span>
          </button>
        </form>

        {/* Standard Deliverables to Agree (To be confirmed) — separate from confirmed-only checklist */}
        <div className="pt-4 border-t border-slate-200 space-y-2.5">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Standard deliverables to agree (To be confirmed)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Typical {sections.projectTypeLabel.toLowerCase()} deliverables to
              confirm with the client before finalizing scope.
            </p>
          </div>
          <ul className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/50">
            {standardDeliverables.map((label) => (
              <li
                key={label}
                className="flex items-center justify-between gap-3 px-3.5 py-2 text-sm"
              >
                <span className="text-slate-800">{label}</span>
                <span className="text-xs font-medium text-amber-800 shrink-0">
                  To be confirmed
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Direct Markdown Export & Manual Override */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Editable Brief Text (Markdown)
            </h3>
            <p className="text-xs text-slate-500">
              Edit final Markdown directly before pasting into your proposal,
              Notion, or email.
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
          lang={lang}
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
