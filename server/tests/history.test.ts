import { describe, expect, it } from "vitest";
import { isItemInConflict } from "../../client/src/utils/briefFormatter.ts";
import {
  formatClientQuestionsEmail,
  formatDeliverablesChecklistText,
  formatDraftBriefMarkdown,
} from "../../client/src/utils/briefFormatter.ts";
import {
  buildExportMarkdown,
  buildPrintableHtml,
  buildQuestionItemsWithConflicts,
  formatExportFilename,
  formatPrintableHtmlFilename,
} from "../../client/src/utils/exportBundle.ts";
import {
  buildHistoryChangelog,
  cloneAnalysis,
  createSnapshot,
  diffSnapshots,
  getSnapshotCounts,
  type VersionSnapshot,
} from "../../client/src/utils/versionHistory.ts";
import { analyzeRequest, updateAnalysisWithReply } from "../pipeline.ts";
import { HISTORY_TEST_CASES } from "./historyCases.ts";

describe("BriefReady Version History & Export", () => {
  it("tracks multi-reply resolutions with exact quotes, non-mutating snapshots, and accurate counts", async () => {
    const scenario = HISTORY_TEST_CASES[0];

    const initialAnalysis = await analyzeRequest({
      text: scenario.originalText,
      disableAi: true,
    });
    const originalSnapshot = createSnapshot({
      id: "snap-orig",
      label: "Original request",
      replyText: "",
      analysis: initialAnalysis,
      timestamp: "2026-12-18T10:00:00.000Z",
    });
    const originalSnapshotCopy = cloneAnalysis(initialAnalysis);

    const reply1Text = scenario.replies[0];
    const reply1Analysis = await updateAnalysisWithReply({
      originalText: scenario.originalText,
      replyText: reply1Text,
      existingAnalysis: originalSnapshot.analysis,
      disableAi: true,
    });
    const reply1Snapshot = createSnapshot({
      id: "snap-r1",
      label: "Reply 1",
      replyText: reply1Text,
      analysis: reply1Analysis,
      timestamp: "2026-12-18T10:05:00.000Z",
    });

    const reply2Text = scenario.replies[1];
    const reply2Analysis = await updateAnalysisWithReply({
      originalText: `${scenario.originalText}\n${reply1Text}`,
      replyText: reply2Text,
      existingAnalysis: reply1Snapshot.analysis,
      disableAi: true,
    });
    const reply2Snapshot = createSnapshot({
      id: "snap-r2",
      label: "Reply 2",
      replyText: reply2Text,
      analysis: reply2Analysis,
      timestamp: "2026-12-18T10:10:00.000Z",
    });

    // Original snapshot must never be mutated by subsequent updates
    expect(originalSnapshot.analysis).toEqual(originalSnapshotCopy);

    const snapshots: VersionSnapshot[] = [
      originalSnapshot,
      reply1Snapshot,
      reply2Snapshot,
    ];

    // Counts always add up to total items in every snapshot
    for (const snap of snapshots) {
      const counts = getSnapshotCounts(snap.analysis);
      expect(
        counts.confirmed + counts.unclear + counts.missing + counts.inConflict
      ).toBe(snap.analysis.items.length);
    }

    const diff1 = diffSnapshots(originalSnapshot, reply1Snapshot);
    expect(diff1.previousLabel).toBe("Original request");
    expect(diff1.nextLabel).toBe("Reply 1");
    expect(diff1.resolved.length).toBeGreaterThanOrEqual(2);

    for (const res of diff1.resolved) {
      expect(res.resolvedIn).toBe("Reply 1");
      if (
        res.quote !== undefined &&
        typeof res.start === "number" &&
        typeof res.end === "number" &&
        res.source === "client-reply"
      ) {
        expect(res.quote).toBe(reply1Text.slice(res.start, res.end));
      }
    }

    for (const open of diff1.stillOpen) {
      expect(["unclear", "missing", "conflict"]).toContain(open.kind);
    }

    const diff2 = diffSnapshots(reply1Snapshot, reply2Snapshot);
    expect(diff2.previousLabel).toBe("Reply 1");
    expect(diff2.nextLabel).toBe("Reply 2");
    expect(diff2.resolved.length).toBeGreaterThanOrEqual(1);
    for (const res of diff2.resolved) {
      expect(res.resolvedIn).toBe("Reply 2");
      if (
        res.quote !== undefined &&
        typeof res.start === "number" &&
        typeof res.end === "number" &&
        res.source === "client-reply"
      ) {
        expect(res.quote).toBe(reply2Text.slice(res.start, res.end));
      }
    }

    // Changelog returns 2 step diffs for 3 snapshots
    const changelog = buildHistoryChangelog(snapshots);
    expect(changelog).toHaveLength(2);
  });

  it("never counts conflicted items as confirmed or resolved across updates", async () => {
    const scenario = HISTORY_TEST_CASES[1];

    const initialAnalysis = await analyzeRequest({
      text: scenario.originalText,
      disableAi: true,
    });
    expect(initialAnalysis.conflicts.length).toBeGreaterThanOrEqual(2);

    const origSnap = createSnapshot({
      label: "Original request",
      replyText: "",
      analysis: initialAnalysis,
    });

    const origCounts = getSnapshotCounts(origSnap.analysis);
    const conflictedItems = origSnap.analysis.items.filter((i) =>
      isItemInConflict(i, origSnap.analysis.conflicts)
    );
    expect(conflictedItems.length).toBeGreaterThan(0);
    expect(origCounts.inConflict).toBe(conflictedItems.length);
    expect(
      origCounts.confirmed +
        origCounts.unclear +
        origCounts.missing +
        origCounts.inConflict
    ).toBe(origSnap.analysis.items.length);

    const replyText = scenario.replies[0];
    const updatedAnalysis = await updateAnalysisWithReply({
      originalText: scenario.originalText,
      replyText,
      existingAnalysis: origSnap.analysis,
      disableAi: true,
    });
    const replySnap = createSnapshot({
      label: "Reply 1",
      replyText,
      analysis: updatedAnalysis,
    });

    const diff = diffSnapshots(origSnap, replySnap);

    // No conflicted item may appear in resolved
    for (const res of diff.resolved) {
      const matched = updatedAnalysis.items.find((i) => i.id === res.id);
      if (matched) {
        expect(isItemInConflict(matched, updatedAnalysis.conflicts)).toBe(false);
      }
    }

    // Still open includes active conflicts
    const openConflicts = diff.stillOpen.filter((o) => o.kind === "conflict");
    expect(openConflicts.length).toBe(updatedAnalysis.conflicts.length);
  });

  it("preserves exact UTF-8 slices for Tamil requests and Tamil/English replies", async () => {
    const scenario = HISTORY_TEST_CASES[2];

    const initialAnalysis = await analyzeRequest({
      text: scenario.originalText,
      disableAi: true,
    });
    const origSnap = createSnapshot({
      label: "Original request",
      replyText: "",
      analysis: initialAnalysis,
    });

    const replyText = scenario.replies[0];
    const replyAnalysis = await updateAnalysisWithReply({
      originalText: scenario.originalText,
      replyText,
      existingAnalysis: origSnap.analysis,
      disableAi: true,
    });
    const replySnap = createSnapshot({
      label: "Reply 1",
      replyText,
      analysis: replyAnalysis,
    });

    const diff = diffSnapshots(origSnap, replySnap);
    for (const entry of [...diff.resolved, ...diff.added]) {
      if (
        entry.quote !== undefined &&
        typeof entry.start === "number" &&
        typeof entry.end === "number" &&
        entry.source === "client-reply"
      ) {
        expect(entry.quote).toBe(replyText.slice(entry.start, entry.end));
      }
    }

    const md = buildExportMarkdown({
      analysis: replyAnalysis,
      originalText: scenario.originalText,
      snapshots: [origSnap, replySnap],
      askInClientLanguage: true,
      exportDate: new Date(2026, 11, 18),
    });
    expect(md).toContain("₹25,000");
    expect(md).toContain("எனக்கு ஒரு வெப்சைட் வேண்டும்");

    const html = buildPrintableHtml({
      analysis: replyAnalysis,
      originalText: scenario.originalText,
      snapshots: [origSnap, replySnap],
      askInClientLanguage: true,
      exportDate: new Date(2026, 11, 18),
    });
    expect(html).toContain('lang="ta"');
    expect(html).toContain("Noto Sans Tamil");
    expect(html).toContain("Noto Sans Devanagari");
    expect(html).toContain("@page { size: A4; margin: 16mm; }");
  });

  it("embeds exact outputs of formatDraftBriefMarkdown, formatDeliverablesChecklistText, and formatClientQuestionsEmail in export", async () => {
    const scenario = HISTORY_TEST_CASES[0];
    const initialAnalysis = await analyzeRequest({
      text: scenario.originalText,
      disableAi: true,
    });
    const reply1Text = scenario.replies[0];
    const updatedAnalysis = await updateAnalysisWithReply({
      originalText: scenario.originalText,
      replyText: reply1Text,
      existingAnalysis: initialAnalysis,
      disableAi: true,
    });

    const questionItems = buildQuestionItemsWithConflicts(updatedAnalysis);
    const expectedBrief = formatDraftBriefMarkdown(
      updatedAnalysis,
      [],
      scenario.originalText
    );
    const expectedChecklist = formatDeliverablesChecklistText(
      updatedAnalysis,
      []
    );
    const expectedQuestions = formatClientQuestionsEmail(
      questionItems,
      undefined,
      updatedAnalysis.projectType,
      undefined,
      "en"
    );

    const exportedMarkdown = buildExportMarkdown({
      analysis: updatedAnalysis,
      originalText: scenario.originalText,
      snapshots: [
        createSnapshot({
          label: "Original request",
          replyText: "",
          analysis: initialAnalysis,
        }),
        createSnapshot({
          label: "Reply 1",
          replyText: reply1Text,
          analysis: updatedAnalysis,
        }),
      ],
      exportDate: new Date(2026, 11, 18),
    });

    expect(exportedMarkdown).toContain(expectedBrief);
    expect(exportedMarkdown).toContain(expectedChecklist);
    expect(exportedMarkdown).toContain(expectedQuestions);
    expect(formatExportFilename(new Date(2026, 11, 18))).toBe(
      "briefready-brief-2026-12-18.md"
    );
  });

  it("handles empty and single-snapshot history safely and escapes HTML in printable export", async () => {
    expect(buildHistoryChangelog([])).toEqual([]);
    expect(diffSnapshots(null, null)).toEqual({
      previousLabel: "",
      nextLabel: "",
      resolved: [],
      stillUnclear: [],
      added: [],
      removed: [],
      conflicts: [],
      stillOpen: [],
    });

    const xssRequest =
      'Need a <script>alert("xss")</script> website for our business quickly.';
    const analysis = await analyzeRequest({
      text: xssRequest,
      disableAi: true,
    });
    const singleSnap = createSnapshot({
      label: "Original request",
      replyText: "",
      analysis,
    });

    expect(buildHistoryChangelog([singleSnap])).toEqual([]);
    const singleDiff = diffSnapshots(null, singleSnap);
    expect(singleDiff.resolved).toEqual([]);
    expect(singleDiff.added).toEqual([]);
    expect(singleDiff.removed).toEqual([]);

    const printableHtml = buildPrintableHtml({
      analysis,
      originalText: xssRequest,
      snapshots: [singleSnap],
    });
    expect(printableHtml).not.toContain('<script>alert("xss")</script>');
    expect(printableHtml).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
  });

  it("buildPrintableHtml includes title, checklist, questions, conflicts, change log, UTF-8 meta tag, and unchanged Tamil quote", async () => {
    const conflictScenario = HISTORY_TEST_CASES[1];
    const initialAnalysis = await analyzeRequest({
      text: conflictScenario.originalText,
      disableAi: true,
    });
    const origSnap = createSnapshot({
      label: "Original request",
      replyText: "",
      analysis: initialAnalysis,
    });

    const replyText = conflictScenario.replies[0];
    const updatedAnalysis = await updateAnalysisWithReply({
      originalText: conflictScenario.originalText,
      replyText,
      existingAnalysis: initialAnalysis,
      disableAi: true,
    });
    const replySnap = createSnapshot({
      label: "Reply 1",
      replyText,
      analysis: updatedAnalysis,
    });

    const exportDate = new Date(2026, 11, 18);
    const html = buildPrintableHtml({
      analysis: updatedAnalysis,
      originalText: conflictScenario.originalText,
      snapshots: [origSnap, replySnap],
      exportDate,
    });

    expect(html).toContain('<meta charset="utf-8" />');
    expect(html).toContain("<h1>Project Brief — Website</h1>");
    expect(html).toContain("<h2>Deliverables Checklist</h2>");
    expect(html).toContain("<h2>Client Questions Message</h2>");
    expect(html).toContain("<h2>Conflicting Statements (");
    expect(html).toContain("<h3>Change Log</h3>");
    expect(html).toContain("Original request → Reply 1");
    expect(html).toContain("@page { size: A4; margin: 16mm; }");
    expect(html).toContain("Noto Sans Tamil");
    expect(html).toContain("Noto Sans Devanagari");
    expect(formatPrintableHtmlFilename(exportDate)).toBe(
      "briefready-brief-2026-12-18.html"
    );

    const tamilScenario = HISTORY_TEST_CASES[2];
    const tamilAnalysis = await analyzeRequest({
      text: tamilScenario.originalText,
      disableAi: true,
    });
    const tamilHtml = buildPrintableHtml({
      analysis: tamilAnalysis,
      originalText: tamilScenario.originalText,
      snapshots: [
        createSnapshot({
          label: "Original request",
          replyText: "",
          analysis: tamilAnalysis,
        }),
      ],
      exportDate,
    });
    const tamilQuotedItem = tamilAnalysis.items.find(
      (i) => i.quote && /[\u0B80-\u0BFF]/.test(i.quote)
    );
    expect(tamilQuotedItem?.quote).toBeDefined();
    expect(tamilHtml).toContain('<meta charset="utf-8" />');
    expect(tamilHtml).toContain(tamilQuotedItem!.quote!);
  });
});
