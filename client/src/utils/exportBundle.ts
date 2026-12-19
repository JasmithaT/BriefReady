import type {
  Analysis,
  Conflict,
  DetectedLanguage,
  Item,
} from "../../../shared/schema.ts";
import {
  buildConfirmedBriefSections,
  formatClientQuestionsEmail,
  formatDeliverablesChecklistText,
  formatDraftBriefMarkdown,
  isItemInConflict,
  PROJECT_TYPE_LABELS,
} from "./briefFormatter.ts";
import {
  buildHistoryChangelog,
  filterActiveConflicts,
  getSnapshotCounts,
  type SnapshotDiff,
  type VersionSnapshot,
} from "./versionHistory.ts";

export interface ExportBundleOptions {
  analysis: Analysis;
  originalText: string;
  snapshots?: VersionSnapshot[];
  dismissedConflictIds?: Set<string>;
  customDeliverables?: string[];
  editedBriefMarkdown?: string | null;
  questionItems?: Item[];
  selectedQuestionIds?: Set<string>;
  editedQuestions?: Record<string, string>;
  askInClientLanguage?: boolean;
  exportDate?: Date;
}

export function formatExportDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatExportFilename(date: Date = new Date()): string {
  return `briefready-brief-${formatExportDate(date)}.md`;
}

export function formatPrintableHtmlFilename(date: Date = new Date()): string {
  return `briefready-brief-${formatExportDate(date)}.html`;
}

function buildEffectiveAnalysis(
  analysis: Analysis,
  dismissedConflictIds?: Set<string>
): Analysis {
  const activeConflicts = filterActiveConflicts(
    analysis.conflicts,
    dismissedConflictIds
  );
  if (
    dismissedConflictIds &&
    dismissedConflictIds.size > 0 &&
    activeConflicts.length !== (analysis.conflicts?.length ?? 0)
  ) {
    return {
      ...analysis,
      conflicts: activeConflicts,
    };
  }
  return analysis;
}

export function buildQuestionItemsWithConflicts(
  analysis: Analysis,
  dismissedConflictIds?: Set<string>
): Item[] {
  const activeConflicts = filterActiveConflicts(
    analysis.conflicts,
    dismissedConflictIds
  );
  const conflictQuestionItems: Item[] = activeConflicts.map((c) => ({
    id: c.id,
    status: "unclear",
    category:
      c.kind === "budget"
        ? "budget"
        : c.kind === "deadline"
          ? "date"
          : "scope",
    title: c.title,
    quote: `"${c.quotes[0].quote}" vs "${c.quotes[1].quote}"`,
    question: c.question,
    priority: 1,
    source: "rules",
  }));
  return conflictQuestionItems.length > 0
    ? [...conflictQuestionItems, ...analysis.items]
    : analysis.items;
}

function formatDiffLines(diff: SnapshotDiff): string[] {
  const lines: string[] = [
    `### ${diff.previousLabel} -> ${diff.nextLabel}`,
  ];

  if (diff.resolved.length > 0) {
    lines.push("#### Resolved");
    for (const entry of diff.resolved) {
      const prevLabel =
        entry.previousStatus === "in_conflict"
          ? "In conflict"
          : entry.previousStatus === "unclear"
            ? "Unclear"
            : "Missing";
      const evidencePart =
        entry.quote !== undefined
          ? ` — Evidence: "${entry.quote}"${
              typeof entry.start === "number" && typeof entry.end === "number"
                ? ` [${entry.start}..${entry.end}]`
                : ""
            }`
          : "";
      lines.push(
        `- ${entry.title} (${prevLabel} -> Confirmed in ${entry.resolvedIn}${evidencePart})`
      );
    }
  }

  if (diff.added.length > 0) {
    lines.push(`#### New in ${diff.nextLabel}`);
    for (const entry of diff.added) {
      const statusLabel = entry.inConflict
        ? "In conflict"
        : entry.status === "confirmed"
          ? "Confirmed"
          : entry.status === "unclear"
            ? "Unclear"
            : "Missing";
      const evidencePart = entry.quote
        ? ` — "${entry.quote}"${
            typeof entry.start === "number" && typeof entry.end === "number"
              ? ` [${entry.start}..${entry.end}]`
              : ""
          }`
        : "";
      lines.push(`- ${entry.title} [${statusLabel}]${evidencePart}`);
    }
  }

  if (diff.stillUnclear.length > 0) {
    lines.push("#### Still unclear");
    for (const entry of diff.stillUnclear) {
      lines.push(
        `- ${entry.title}${entry.quote ? ` ("${entry.quote}")` : ""}`
      );
    }
  }

  if (diff.removed.length > 0) {
    lines.push(`#### Removed in ${diff.nextLabel}`);
    for (const entry of diff.removed) {
      lines.push(`- ${entry.title}`);
    }
  }

  if (diff.conflicts.length > 0) {
    lines.push("#### Conflicts changed");
    for (const c of diff.conflicts) {
      lines.push(
        `- ${c.title} (${c.change} in ${c.label}): "${c.quotes[0].quote}" vs "${c.quotes[1].quote}"`
      );
    }
  }

  if (diff.stillOpen.length > 0) {
    lines.push(`#### Still open (${diff.stillOpen.length})`);
    for (const open of diff.stillOpen) {
      lines.push(`- ${open.title}`);
    }
  }

  return lines;
}

export function buildExportMarkdown(options: ExportBundleOptions): string {
  const {
    analysis,
    originalText,
    snapshots = [],
    dismissedConflictIds,
    customDeliverables = [],
    editedBriefMarkdown,
    questionItems,
    selectedQuestionIds,
    editedQuestions,
    askInClientLanguage = false,
    exportDate = new Date(),
  } = options;

  const effectiveAnalysis = buildEffectiveAnalysis(
    analysis,
    dismissedConflictIds
  );

  const briefMarkdown =
    editedBriefMarkdown && editedBriefMarkdown.trim().length > 0
      ? editedBriefMarkdown.trim()
      : formatDraftBriefMarkdown(
          effectiveAnalysis,
          customDeliverables,
          originalText
        );

  const checklistText = formatDeliverablesChecklistText(
    effectiveAnalysis,
    customDeliverables
  );

  const effectiveQuestionItems =
    questionItems ??
    buildQuestionItemsWithConflicts(effectiveAnalysis, dismissedConflictIds);

  const targetLanguage: DetectedLanguage =
    askInClientLanguage &&
    (effectiveAnalysis.language === "ta" || effectiveAnalysis.language === "hi")
      ? effectiveAnalysis.language
      : "en";

  const questionsText = formatClientQuestionsEmail(
    effectiveQuestionItems,
    selectedQuestionIds,
    effectiveAnalysis.projectType,
    editedQuestions,
    targetLanguage
  );

  const sections: string[] = [
    briefMarkdown,
    "",
    "---",
    "",
    `## ${checklistText.split("\n")[0]}`,
    ...checklistText.split("\n").slice(1),
    "",
    "---",
    "",
    "## Client Questions Message",
    questionsText,
  ];

  if (snapshots.length > 0) {
    sections.push("", "---", "", "## Version History");
    for (const snap of snapshots) {
      const counts = getSnapshotCounts(snap.analysis, dismissedConflictIds);
      sections.push(
        `- **${snap.label}** (${snap.timestamp}): ${counts.confirmed} Confirmed, ${counts.unclear} Unclear, ${counts.missing} Missing, ${counts.inConflict} In conflict`
      );
      if (snap.replyText.trim().length > 0) {
        sections.push(`  Client reply: "${snap.replyText.trim()}"`);
      }
    }

    const changelog = buildHistoryChangelog(snapshots, dismissedConflictIds);
    if (changelog.length > 0) {
      sections.push("", "### Change Log");
      for (const diff of changelog) {
        sections.push(...formatDiffLines(diff));
      }
    }
  }

  sections.push(
    "",
    `Exported from BriefReady on ${formatExportDate(exportDate)} (In-memory session only).`
  );

  return sections.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderListOrFallback(
  items: Item[],
  fallbackText = "To be confirmed"
): string {
  if (items.length === 0) {
    return `<p class="tbc">${escapeHtml(fallbackText)}</p>`;
  }
  return `<ul>${items
    .map((item) => {
      const quoteHtml = item.quote
        ? ` <span class="evidence">(Evidence: "${escapeHtml(item.quote)}")</span>`
        : "";
      return `<li>${escapeHtml(item.title)}${quoteHtml}</li>`;
    })
    .join("")}</ul>`;
}

function renderConflictsHtml(conflicts: Conflict[]): string {
  if (conflicts.length === 0) return "";
  return `<section class="card conflict-card">
    <h2>Conflicting Statements (${conflicts.length})</h2>
    <ul>
      ${conflicts
        .map(
          (c) => `<li>
            <strong>${escapeHtml(c.title)}</strong> — To be confirmed<br/>
            <span class="evidence">"${escapeHtml(c.quotes[0].quote)}" [${c.quotes[0].start}..${c.quotes[0].end}] vs "${escapeHtml(c.quotes[1].quote)}" [${c.quotes[1].start}..${c.quotes[1].end}]</span><br/>
            <span class="question">Ask: ${escapeHtml(c.question)}</span>
          </li>`
        )
        .join("")}
    </ul>
  </section>`;
}

export function buildPrintableHtml(options: ExportBundleOptions): string {
  const {
    analysis,
    originalText,
    snapshots = [],
    dismissedConflictIds,
    customDeliverables = [],
    editedBriefMarkdown,
    questionItems,
    selectedQuestionIds,
    editedQuestions,
    askInClientLanguage = false,
    exportDate = new Date(),
  } = options;

  const effectiveAnalysis = buildEffectiveAnalysis(
    analysis,
    dismissedConflictIds
  );
  const briefSections = buildConfirmedBriefSections(effectiveAnalysis);
  const activeConflicts = filterActiveConflicts(
    effectiveAnalysis.conflicts,
    dismissedConflictIds
  );
  const counts = getSnapshotCounts(effectiveAnalysis, dismissedConflictIds);

  const hasBudgetConflict = activeConflicts.some((c) => c.kind === "budget");
  const hasDeadlineConflict = activeConflicts.some(
    (c) => c.kind === "deadline"
  );
  const hasScopeOrQtyConflict = activeConflicts.some(
    (c) => c.kind === "quantity" || c.kind === "scope"
  );

  const conflictFallback =
    "To be confirmed (conflicting statements — see Conflicting Statements)";

  const checklistText = formatDeliverablesChecklistText(
    effectiveAnalysis,
    customDeliverables
  );
  const checklistLines = checklistText.split("\n").slice(1);

  const effectiveQuestionItems =
    questionItems ??
    buildQuestionItemsWithConflicts(effectiveAnalysis, dismissedConflictIds);

  const targetLanguage: DetectedLanguage =
    askInClientLanguage &&
    (effectiveAnalysis.language === "ta" || effectiveAnalysis.language === "hi")
      ? effectiveAnalysis.language
      : "en";

  const questionsText = formatClientQuestionsEmail(
    effectiveQuestionItems,
    selectedQuestionIds,
    effectiveAnalysis.projectType,
    editedQuestions,
    targetLanguage
  );

  const langAttr =
    effectiveAnalysis.language === "ta" || effectiveAnalysis.language === "hi"
      ? ` lang="${effectiveAnalysis.language}"`
      : "";

  const unresolvedItems = effectiveAnalysis.items.filter(
    (i) =>
      i.status !== "confirmed" || isItemInConflict(i, activeConflicts)
  );

  const changelog = buildHistoryChangelog(snapshots, dismissedConflictIds);

  const editedNoteHtml =
    editedBriefMarkdown && editedBriefMarkdown.trim().length > 0
      ? `<section class="card">
          <h2>Edited Draft Brief (Markdown)</h2>
          <pre class="preformatted"${langAttr}>${escapeHtml(editedBriefMarkdown.trim())}</pre>
        </section>`
      : "";

  const historyHtml =
    snapshots.length > 0
      ? `<section class="card">
          <h2>Version History (${snapshots.length} ${snapshots.length === 1 ? "snapshot" : "snapshots"})</h2>
          <ul>
            ${snapshots
              .map((snap) => {
                const sc = getSnapshotCounts(snap.analysis, dismissedConflictIds);
                const replyHtml = snap.replyText.trim()
                  ? `<div class="evidence"${langAttr}>Reply: "${escapeHtml(snap.replyText.trim())}"</div>`
                  : "";
                return `<li>
                  <strong>${escapeHtml(snap.label)}</strong> · ${sc.confirmed} Confirmed, ${sc.unclear} Unclear, ${sc.missing} Missing, ${sc.inConflict} In conflict
                  ${replyHtml}
                </li>`;
              })
              .join("")}
          </ul>
          ${
            changelog.length > 0
              ? `<div class="changelog-group">
                  <h3>Change Log</h3>
                  ${changelog
                    .map(
                      (diff) => `<div class="changelog-step">
                        <h4>${escapeHtml(diff.previousLabel)} → ${escapeHtml(diff.nextLabel)}</h4>
                        ${
                          diff.resolved.length > 0
                            ? `<p><strong>Resolved (${diff.resolved.length}):</strong> ${diff.resolved
                                .map(
                                  (r) =>
                                    `${escapeHtml(r.title)} (${escapeHtml(r.resolvedIn)}${r.quote ? `: "${escapeHtml(r.quote)}"` : ""})`
                                )
                                .join("; ")}</p>`
                            : ""
                        }
                        ${
                          diff.added.length > 0
                            ? `<p><strong>New (${diff.added.length}):</strong> ${diff.added
                                .map(
                                  (a) =>
                                    `${escapeHtml(a.title)}${a.quote ? ` ("${escapeHtml(a.quote)}")` : ""}`
                                )
                                .join("; ")}</p>`
                            : ""
                        }
                        ${
                          diff.stillUnclear.length > 0
                            ? `<p><strong>Still unclear (${diff.stillUnclear.length}):</strong> ${diff.stillUnclear
                                .map((u) => escapeHtml(u.title))
                                .join("; ")}</p>`
                            : ""
                        }
                        ${
                          diff.removed.length > 0
                            ? `<p><strong>Removed (${diff.removed.length}):</strong> ${diff.removed
                                .map((rm) => escapeHtml(rm.title))
                                .join("; ")}</p>`
                            : ""
                        }
                        ${
                          diff.conflicts.length > 0
                            ? `<p><strong>Conflicts changed (${diff.conflicts.length}):</strong> ${diff.conflicts
                                .map(
                                  (c) =>
                                    `${escapeHtml(c.title)} (${escapeHtml(c.change)} in ${escapeHtml(c.label)})`
                                )
                                .join("; ")}</p>`
                            : ""
                        }
                      </div>`
                    )
                    .join("")}
                </div>`
              : ""
          }
        </section>`
      : "";

  const dateStr = formatExportDate(exportDate);
  const projectLabel = PROJECT_TYPE_LABELS[effectiveAnalysis.projectType];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>BriefReady — ${escapeHtml(projectLabel)} Project Brief (${escapeHtml(dateStr)})</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      color: #0f172a;
      background: #ffffff;
      font-family: "Instrument Sans", "Plus Jakarta Sans", "Noto Sans Tamil", "Noto Sans Devanagari", "Tamil Sangam MN", "Kohinoor Devanagari", "Nirmala UI", "Lohit Tamil", "Lohit Devanagari", -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 13px;
      line-height: 1.55;
    }
    .header {
      border-bottom: 2px solid #1e293b;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .header h1 {
      margin: 0 0 4px 0;
      font-size: 20px;
      color: #0f172a;
    }
    .meta {
      color: #475569;
      font-size: 12px;
    }
    .counts {
      margin-top: 8px;
      font-weight: 600;
      font-size: 12px;
      color: #1e293b;
    }
    .card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 12px 14px;
      margin-bottom: 14px;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .conflict-card {
      border-color: #fdba74;
      background: #fff7ed;
    }
    h2 {
      margin: 0 0 8px 0;
      font-size: 14px;
      color: #0f172a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
      break-after: avoid;
      page-break-after: avoid;
    }
    h3 {
      margin: 10px 0 4px 0;
      font-size: 13px;
      color: #0f172a;
      break-after: avoid;
      page-break-after: avoid;
    }
    h4 {
      margin: 8px 0 4px 0;
      font-size: 12.5px;
      color: #1e293b;
      break-after: avoid;
      page-break-after: avoid;
    }
    ul {
      margin: 0;
      padding-left: 18px;
    }
    li {
      margin-bottom: 4px;
      overflow-wrap: anywhere;
      word-break: break-word;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .evidence {
      color: #475569;
      font-size: 12px;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .question {
      color: #1e3a8a;
      font-size: 12px;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .tbc {
      margin: 0;
      color: #92400e;
      font-weight: 600;
    }
    .preformatted {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: break-word;
      font-family: inherit;
      font-size: 12.5px;
      line-height: 1.55;
    }
    .changelog-group {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
    }
    .changelog-step {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px dashed #e2e8f0;
      font-size: 12px;
      overflow-wrap: anywhere;
      word-break: break-word;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .changelog-step p {
      margin: 4px 0;
    }
    .footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      color: #64748b;
      font-size: 11px;
    }
    @media print {
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .card {
        border-color: #cbd5e1;
      }
    }
  </style>
</head>
<body>
  <header class="header">
    <h1>Project Brief — ${escapeHtml(projectLabel)}</h1>
    <div class="meta">BriefReady Verified Scope Summary · Exported ${escapeHtml(dateStr)}</div>
    <div class="counts">
      ${counts.confirmed} Confirmed · ${counts.unclear} Unclear · ${counts.missing} Missing · ${counts.inConflict} In conflict${counts.conflictCount > 0 ? ` (${counts.conflictCount} ${counts.conflictCount === 1 ? "conflict" : "conflicts"})` : ""}
    </div>
  </header>

  ${editedNoteHtml}

  <section class="card">
    <h2>Deliverables</h2>
    ${renderListOrFallback(briefSections.deliverables)}
  </section>

  <section class="card">
    <h2>Scope &amp; Features (Confirmed Only)</h2>
    ${renderListOrFallback(
      briefSections.scopeAndFeatures,
      hasScopeOrQtyConflict ? conflictFallback : "To be confirmed"
    )}
  </section>

  <section class="card">
    <h2>Existing Project Context</h2>
    ${renderListOrFallback(briefSections.existingContext)}
  </section>

  <section class="card">
    <h2>Timeline &amp; Deadlines</h2>
    ${renderListOrFallback(
      briefSections.timeline,
      hasDeadlineConflict ? conflictFallback : "To be confirmed"
    )}
  </section>

  <section class="card">
    <h2>Budget</h2>
    ${renderListOrFallback(
      briefSections.budget,
      hasBudgetConflict ? conflictFallback : "To be confirmed"
    )}
  </section>

  <section class="card">
    <h2>Responsibilities &amp; Client Inputs</h2>
    ${renderListOrFallback(briefSections.responsibilities)}
  </section>

  <section class="card">
    <h2>Technical Constraints &amp; Style</h2>
    ${renderListOrFallback(briefSections.constraintsAndStyle)}
  </section>

  <section class="card">
    <h2>Deliverables Checklist</h2>
    <ul>
      ${checklistLines
        .map((line) => `<li>${escapeHtml(line.replace(/^- \[ \] /, "☐ "))}</li>`)
        .join("")}
    </ul>
  </section>

  ${renderConflictsHtml(activeConflicts)}

  <section class="card">
    <h2>Unresolved Items (To be confirmed)</h2>
    ${
      unresolvedItems.length > 0
        ? `<ul>${unresolvedItems
            .map(
              (i) =>
                `<li>${escapeHtml(i.title)}: To be confirmed${
                  i.quote ? ` <span class="evidence">(Flagged: "${escapeHtml(i.quote)}")</span>` : ""
                }</li>`
            )
            .join("")}</ul>`
        : `<p>None — all tracked items confirmed.</p>`
    }
  </section>

  <section class="card">
    <h2>Client Questions Message</h2>
    <pre class="preformatted"${langAttr}>${escapeHtml(questionsText)}</pre>
  </section>

  ${historyHtml}

  <section class="card">
    <h2>Original Client Request</h2>
    <pre class="preformatted"${langAttr}>${escapeHtml(originalText.length > 0 ? originalText : "To be confirmed")}</pre>
  </section>

  <footer class="footer">
    Generated from verified client evidence in BriefReady (in-memory session only, nothing stored on server).
  </footer>
</body>
</html>`;
}
