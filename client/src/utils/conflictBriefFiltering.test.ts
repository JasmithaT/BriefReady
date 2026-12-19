import { describe, expect, it } from "vitest";
import { analyzeRequest } from "../../../server/pipeline.ts";
import {
  countEvidenceItems,
  filterEvidenceItems,
} from "../components/EvidencePanel.tsx";
import { buildSegments } from "../components/HighlightedEvidenceText.tsx";
import {
  buildConfirmedBriefSections,
  buildEditableBriefFields,
  formatDeliverablesChecklistText,
  formatDraftBriefMarkdown,
  formatEditableBriefMarkdown,
  isItemInConflict,
  SAMPLE_REQUESTS,
} from "./briefFormatter.ts";
import { buildExportMarkdown, buildPrintableHtml } from "./exportBundle.ts";
import { createSnapshot, getSnapshotCounts } from "./versionHistory.ts";

const BAKERY_CONFLICT_TEXT =
  "I need a 5 page website for my bakery. Actually it should have 10 pages with a gallery. Our budget is $500. We can pay up to $2,000 if needed. We want to launch by March 10. The shop must be live by April 2. I only need a simple site. We also want a blog and online store.";

function extractSection(markdown: string, heading: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(
    `(?:^|\\n)## ${escaped}\\n([\\s\\S]*?)(?=\\n## |(?![\\s\\S]))`
  ).exec(markdown);
  return match ? match[1].trim() : "";
}

describe("Conflict filtering in Draft Brief, Checklist, and Evidence Helpers", () => {
  it("excludes conflicting budget, timeline, and scope statements from confirmed sections while keeping website deliverable confirmed and listing all 4 conflicts", async () => {
    const analysis = await analyzeRequest({
      text: BAKERY_CONFLICT_TEXT,
      disableAi: true,
    });

    expect(analysis.conflicts).toHaveLength(4);
    expect(analysis.conflicts.map((c) => c.kind).sort()).toEqual([
      "budget",
      "deadline",
      "quantity",
      "scope",
    ]);

    const sections = buildConfirmedBriefSections(analysis);
    expect(
      sections.deliverables.some((d) => /website/i.test(d.title))
    ).toBe(true);
    expect(sections.budget).toEqual([]);
    expect(sections.timeline).toEqual([]);
    expect(
      sections.scopeAndFeatures.some((i) => /5 page|10 pages/i.test(i.title))
    ).toBe(false);

    const editableBrief = formatEditableBriefMarkdown(
      analysis,
      buildEditableBriefFields(analysis),
      [],
      BAKERY_CONFLICT_TEXT
    );
    const draftBrief = formatDraftBriefMarkdown(
      analysis,
      [],
      BAKERY_CONFLICT_TEXT
    );
    const checklistText = formatDeliverablesChecklistText(analysis);

    const openItemsCount = analysis.items.filter(
      (i) => i.status === "unclear" || i.status === "missing"
    ).length;
    const expectedToBeConfirmed = openItemsCount + analysis.conflicts.length;
    expect(editableBrief).toContain(
      `(${sections.deliverables.length} confirmed, ${expectedToBeConfirmed} to be confirmed, 4 conflicting)`
    );

    const expectedConflictLine =
      "- To be confirmed (conflicting statements, see Conflicting Statements below)";

    for (const brief of [editableBrief, draftBrief]) {
      const budgetSection = extractSection(brief, "Budget");
      expect(budgetSection).not.toContain("$500");
      expect(budgetSection).not.toContain("$2,000");
      expect(budgetSection).toBe(expectedConflictLine);

      const timelineHeading =
        brief === editableBrief ? "Deadline" : "Timeline & Deadlines";
      const timelineSection = extractSection(brief, timelineHeading);
      expect(timelineSection).not.toContain("March 10");
      expect(timelineSection).not.toContain("April 2");
      expect(timelineSection).toBe(expectedConflictLine);

      const scopeHeading =
        brief === editableBrief
          ? "Confirmed Scope"
          : "Scope & Features (Confirmed Only)";
      const scopeSection = extractSection(brief, scopeHeading);
      expect(scopeSection).not.toContain("5 page");
      expect(scopeSection).not.toContain("10 pages");
      expect(scopeSection).toBe(expectedConflictLine);

      const deliverablesChecklist = extractSection(
        brief,
        "Confirmed Deliverables Checklist"
      );
      expect(deliverablesChecklist).toContain("website");

      const conflictsSection = extractSection(brief, "Conflicting Statements");
      expect(conflictsSection).toContain("5 page");
      expect(conflictsSection).toContain("10 pages");
      expect(conflictsSection).toContain("$500");
      expect(conflictsSection).toContain("$2,000");
      expect(conflictsSection).toContain("March 10");
      expect(conflictsSection).toContain("April 2");
      expect(conflictsSection).toContain("only need a simple site");
      expect(conflictsSection).toContain("also want a blog and online store");
      expect(conflictsSection).toContain("To be confirmed");
    }

    expect(checklistText).toContain("website");
    expect(checklistText).not.toContain("5 page");
    expect(checklistText).not.toContain("10 pages");

    // Non-overlapping feature alongside quantity conflict stays confirmed
    const mixedNonOverlapping = await analyzeRequest({
      text: "We need a website with a blog. Actually it needs 5 pages. On second thought make it 10 pages.",
      disableAi: true,
    });
    const mixedSections = buildConfirmedBriefSections(mixedNonOverlapping);
    expect(mixedSections.deliverables.some((d) => /website/i.test(d.title))).toBe(true);
    expect(mixedSections.scopeAndFeatures.some((f) => /blog/i.test(f.title))).toBe(true);
    expect(mixedSections.scopeAndFeatures.some((f) => /5 pages|10 pages/i.test(f.title))).toBe(false);
  });

  it("keeps brief markdown and helper results identical for a clean request with no conflicts", async () => {
    const cleanText = SAMPLE_REQUESTS[1].text;
    const analysis = await analyzeRequest({
      text: cleanText,
      disableAi: true,
    });
    expect(analysis.conflicts).toEqual([]);

    for (const item of analysis.items) {
      expect(isItemInConflict(item, analysis.conflicts)).toBe(false);
      expect(isItemInConflict(item, undefined)).toBe(false);
      expect(isItemInConflict(item, [])).toBe(false);
    }

    const withEmptyConflicts = formatEditableBriefMarkdown(
      analysis,
      buildEditableBriefFields(analysis),
      [],
      cleanText
    );
    const withoutConflictsField = formatEditableBriefMarkdown(
      { ...analysis, conflicts: [] },
      buildEditableBriefFields({ ...analysis, conflicts: [] }),
      [],
      cleanText
    );

    expect(withEmptyConflicts).toBe(withoutConflictsField);
    expect(withEmptyConflicts).not.toContain("## Conflicting Statements");
    expect(
      formatDraftBriefMarkdown(analysis, [], cleanText)
    ).not.toContain("## Conflicting Statements");
  });

  it("restores conflicted items to confirmed status when their conflict is removed", async () => {
    const analysis = await analyzeRequest({
      text: BAKERY_CONFLICT_TEXT,
      disableAi: true,
    });

    const budgetItems = analysis.items.filter(
      (i) => i.status === "confirmed" && i.category === "budget"
    );
    expect(budgetItems.length).toBeGreaterThanOrEqual(2);
    for (const item of budgetItems) {
      expect(isItemInConflict(item, analysis.conflicts)).toBe(true);
    }

    const blogItem = analysis.items.find(
      (i) => i.status === "confirmed" && /blog/i.test(i.title)
    );
    expect(blogItem).toBeDefined();
    // "blog" [250..254] falls inside "also want a blog and online store" [238..271]
    expect(isItemInConflict(blogItem!, analysis.conflicts)).toBe(true);

    // Dismiss budget conflict and scope conflict -> their items immediately return to normal confirmed state
    const afterBudgetRemoved = analysis.conflicts.filter(
      (c) => c.kind !== "budget"
    );
    for (const item of budgetItems) {
      expect(isItemInConflict(item, afterBudgetRemoved)).toBe(false);
    }

    const budgetRecoveredSections = buildConfirmedBriefSections({
      ...analysis,
      conflicts: afterBudgetRemoved,
    });
    expect(budgetRecoveredSections.budget.length).toBe(budgetItems.length);

    const afterScopeRemoved = analysis.conflicts.filter(
      (c) => c.kind !== "scope"
    );
    expect(isItemInConflict(blogItem!, afterScopeRemoved)).toBe(false);

    const recoveredEditable = formatEditableBriefMarkdown(
      { ...analysis, conflicts: afterScopeRemoved },
      buildEditableBriefFields({ ...analysis, conflicts: afterScopeRemoved }),
      [],
      BAKERY_CONFLICT_TEXT
    );
    expect(extractSection(recoveredEditable, "Required Features")).toContain(
      "blog"
    );
  });

  it("builds direct orange conflict segments for un-itemized conflict quotes like '2 logo' vs '5 logo' and reconstructs original text", async () => {
    const logoText =
      "I want a logo for my gym. Please make 2 logo options. Actually, I would like 5 logo options so I can choose.";
    const analysis = await analyzeRequest({
      text: logoText,
      disableAi: true,
    });

    expect(analysis.conflicts).toHaveLength(1);
    const conflict = analysis.conflicts[0];
    expect(conflict.quotes.map((q) => q.quote)).toEqual(["2 logo", "5 logo"]);

    const initialItems = analysis.items.filter(
      (i) => i.source !== "client-reply"
    );
    const segments = buildSegments(logoText, initialItems, analysis.conflicts);

    expect(segments.map((s) => s.text).join("")).toBe(logoText);

    const conflictSegments = segments.filter((s) => Boolean(s.conflict));
    expect(conflictSegments).toHaveLength(2);
    expect(conflictSegments.map((s) => s.text)).toEqual(["2 logo", "5 logo"]);
    expect(conflictSegments.map((s) => [s.start, s.end])).toEqual([
      [conflict.quotes[0].start, conflict.quotes[0].end],
      [conflict.quotes[1].start, conflict.quotes[1].end],
    ]);

    // Out-of-bounds conflict spans are skipped safely without losing text
    const withInvalidBounds = buildSegments(logoText, initialItems, [
      ...analysis.conflicts,
      {
        id: "invalid-bounds",
        kind: "quantity",
        title: "Out of bounds",
        quotes: [
          { quote: "bad", start: logoText.length - 1, end: logoText.length + 5 },
          { quote: "empty", start: 10, end: 10 },
        ],
        question: "Which applies?",
        priority: 1,
        source: "rules",
      },
    ]);
    expect(withInvalidBounds.map((s) => s.text).join("")).toBe(logoText);
    expect(withInvalidBounds.filter((s) => Boolean(s.conflict))).toHaveLength(2);

    // Dismissing conflict removes orange segments immediately
    const afterDismiss = buildSegments(logoText, initialItems, []);
    expect(afterDismiss.map((s) => s.text).join("")).toBe(logoText);
    expect(afterDismiss.filter((s) => Boolean(s.conflict))).toEqual([]);
  });

  it("produces identical highlight segments for a clean request with empty vs omitted conflicts", async () => {
    const cleanText = SAMPLE_REQUESTS[0].text;
    const analysis = await analyzeRequest({
      text: cleanText,
      disableAi: true,
    });
    expect(analysis.conflicts).toEqual([]);

    const initialItems = analysis.items.filter(
      (i) => i.source !== "client-reply"
    );
    const withoutConflicts = buildSegments(cleanText, initialItems);
    const withEmptyConflicts = buildSegments(
      cleanText,
      initialItems,
      analysis.conflicts
    );

    expect(withEmptyConflicts).toEqual(withoutConflicts);
    expect(withEmptyConflicts.map((s) => s.text).join("")).toBe(cleanText);
    expect(withEmptyConflicts.some((s) => Boolean(s.conflict))).toBe(false);
  });

  it("counts bakery sample as Confirmed 1 and In conflict 9 while leaving clean request counts unchanged", async () => {
    const bakeryAnalysis = await analyzeRequest({
      text: BAKERY_CONFLICT_TEXT,
      disableAi: true,
    });
    const bakeryCounts = countEvidenceItems(
      bakeryAnalysis.items,
      bakeryAnalysis.conflicts
    );
    expect(bakeryCounts.confirmed).toBe(1);
    expect(bakeryCounts.inConflict).toBe(9);
    expect(bakeryCounts.all).toBe(bakeryAnalysis.items.length);
    expect(
      bakeryCounts.confirmed +
        bakeryCounts.inConflict +
        bakeryCounts.unclear +
        bakeryCounts.missing
    ).toBe(bakeryCounts.all);

    const allFiltered = filterEvidenceItems(
      bakeryAnalysis.items,
      "all",
      bakeryAnalysis.conflicts
    );
    const confirmedFiltered = filterEvidenceItems(
      bakeryAnalysis.items,
      "confirmed",
      bakeryAnalysis.conflicts
    );
    const conflictFiltered = filterEvidenceItems(
      bakeryAnalysis.items,
      "in-conflict",
      bakeryAnalysis.conflicts
    );
    expect(allFiltered).toEqual(bakeryAnalysis.items);
    expect(confirmedFiltered).toHaveLength(1);
    expect(conflictFiltered).toHaveLength(9);
    expect(
      confirmedFiltered.every(
        (i) => !isItemInConflict(i, bakeryAnalysis.conflicts)
      )
    ).toBe(true);
    expect(
      conflictFiltered.every(
        (i) =>
          i.status === "confirmed" &&
          isItemInConflict(i, bakeryAnalysis.conflicts)
      )
    ).toBe(true);

    const cleanAnalysis = await analyzeRequest({
      text: SAMPLE_REQUESTS[0].text,
      disableAi: true,
    });
    const cleanCounts = countEvidenceItems(
      cleanAnalysis.items,
      cleanAnalysis.conflicts
    );
    expect(cleanCounts.inConflict).toBe(0);
    expect(cleanCounts.confirmed).toBe(
      cleanAnalysis.items.filter((i) => i.status === "confirmed").length
    );
    expect(cleanCounts.unclear).toBe(
      cleanAnalysis.items.filter((i) => i.status === "unclear").length
    );
    expect(cleanCounts.missing).toBe(
      cleanAnalysis.items.filter((i) => i.status === "missing").length
    );
    expect(cleanCounts.all).toBe(cleanAnalysis.items.length);
  });

  it("matches header, first history snapshot, and exported Markdown/HTML counts on bakery and clean requests", async () => {
    const bakeryAnalysis = await analyzeRequest({
      text: BAKERY_CONFLICT_TEXT,
      disableAi: true,
    });
    const bakerySnapshot = createSnapshot({
      label: "Original request",
      replyText: "",
      analysis: bakeryAnalysis,
      timestamp: "2026-12-18T10:00:00.000Z",
    });

    const headerCounts = countEvidenceItems(
      bakeryAnalysis.items,
      bakeryAnalysis.conflicts
    );
    const snapshotCounts = getSnapshotCounts(bakerySnapshot.analysis);

    expect(headerCounts).toEqual({
      all: bakeryAnalysis.items.length,
      confirmed: 1,
      unclear: 1,
      missing: 5,
      inConflict: 9,
    });
    expect(snapshotCounts).toEqual({
      confirmed: headerCounts.confirmed,
      unclear: headerCounts.unclear,
      missing: headerCounts.missing,
      inConflict: headerCounts.inConflict,
      conflictCount: bakeryAnalysis.conflicts.length,
      totalItems: headerCounts.all,
    });
    expect(
      snapshotCounts.confirmed +
        snapshotCounts.unclear +
        snapshotCounts.missing +
        snapshotCounts.inConflict
    ).toBe(bakeryAnalysis.items.length);

    const exportedMd = buildExportMarkdown({
      analysis: bakeryAnalysis,
      originalText: BAKERY_CONFLICT_TEXT,
      snapshots: [bakerySnapshot],
      exportDate: new Date(2026, 11, 18),
    });
    expect(exportedMd).toContain(
      "1 Confirmed, 1 Unclear, 5 Missing, 9 In conflict"
    );

    const exportedHtml = buildPrintableHtml({
      analysis: bakeryAnalysis,
      originalText: BAKERY_CONFLICT_TEXT,
      snapshots: [bakerySnapshot],
      exportDate: new Date(2026, 11, 18),
    });
    expect(exportedHtml).toContain(
      "1 Confirmed · 1 Unclear · 5 Missing · 9 In conflict"
    );
    expect(exportedHtml).toContain(
      "1 Confirmed, 1 Unclear, 5 Missing, 9 In conflict"
    );

    const cleanAnalysis = await analyzeRequest({
      text: SAMPLE_REQUESTS[0].text,
      disableAi: true,
    });
    const cleanSnapshot = createSnapshot({
      label: "Original request",
      replyText: "",
      analysis: cleanAnalysis,
      timestamp: "2026-12-18T10:00:00.000Z",
    });
    const cleanHeaderCounts = countEvidenceItems(
      cleanAnalysis.items,
      cleanAnalysis.conflicts
    );
    const cleanSnapshotCounts = getSnapshotCounts(cleanSnapshot.analysis);

    expect(cleanSnapshotCounts).toEqual({
      confirmed: cleanHeaderCounts.confirmed,
      unclear: cleanHeaderCounts.unclear,
      missing: cleanHeaderCounts.missing,
      inConflict: 0,
      conflictCount: 0,
      totalItems: cleanAnalysis.items.length,
    });
    expect(cleanSnapshotCounts.confirmed).toBe(
      cleanAnalysis.items.filter((i) => i.status === "confirmed").length
    );
    expect(cleanSnapshotCounts.unclear).toBe(
      cleanAnalysis.items.filter((i) => i.status === "unclear").length
    );
    expect(cleanSnapshotCounts.missing).toBe(
      cleanAnalysis.items.filter((i) => i.status === "missing").length
    );
  });
});
