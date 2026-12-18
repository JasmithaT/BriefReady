import { describe, expect, it } from "vitest";
import { SAMPLE_REQUESTS } from "../../client/src/utils/briefFormatter.ts";
import { AnalysisSchema } from "../../shared/schema.ts";
import { detectConflicts } from "../conflictDetector.ts";
import { analyzeRequest, updateAnalysisWithReply } from "../pipeline.ts";
import { CLEAN_REQUEST_CASES, SEEDED_CONFLICT_CASES } from "./conflictCases.ts";

describe("Contradiction Detection", () => {
  it("catches at least 90% of the 15 seeded conflict cases with the expected kind and valid substring offsets", () => {
    let caughtCount = 0;

    for (const testCase of SEEDED_CONFLICT_CASES) {
      const conflicts = detectConflicts(testCase.text);
      const matched = conflicts.some((c) => c.kind === testCase.expectedKind);
      if (matched) {
        caughtCount += 1;
      }

      for (const c of conflicts) {
        expect(c.priority).toBe(1);
        expect(c.source).toBe("rules");
        expect(c.quotes).toHaveLength(2);
        for (const q of c.quotes) {
          expect(q.start).toBeGreaterThanOrEqual(0);
          expect(q.end).toBeGreaterThan(q.start);
          expect(q.end).toBeLessThanOrEqual(testCase.text.length);
          expect(testCase.text.slice(q.start, q.end)).toBe(q.quote);
        }
      }
    }

    const recall = caughtCount / SEEDED_CONFLICT_CASES.length;
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });

  it("produces zero false alarms across all 15 clean requests", () => {
    for (const clean of CLEAN_REQUEST_CASES) {
      const conflicts = detectConflicts(clean.text);
      expect(conflicts, `Expected 0 conflicts for "${clean.id}"`).toEqual([]);
    }
  });

  it("returns [] without throwing on empty, tiny, or single-sentence inputs and is deterministic", () => {
    expect(detectConflicts("")).toEqual([]);
    expect(detectConflicts("   ")).toEqual([]);
    expect(detectConflicts("hi")).toEqual([]);
    expect(
      detectConflicts("We need 5 pages and 8 pages for $1,000 or $2,000 by Friday")
    ).toEqual([]);

    const sample = SEEDED_CONFLICT_CASES[0].text;
    expect(detectConflicts(sample)).toEqual(detectConflicts(sample));
  });

  it("attaches conflicts in analyzeRequest, carries them in updateAnalysisWithReply, and keeps existing sample items identical", async () => {
    for (const sample of SAMPLE_REQUESTS) {
      const analysis = await analyzeRequest({
        text: sample.text,
        disableAi: true,
      });
      expect(analysis.conflicts).toEqual([]);
      expect(analysis.items.length).toBeGreaterThan(0);

      // Verify AnalysisSchema accepts payloads both with and without conflicts field
      const legacyParsed = AnalysisSchema.parse({
        projectType: analysis.projectType,
        items: analysis.items,
        rejectedCount: analysis.rejectedCount,
        aiUsed: analysis.aiUsed,
      });
      expect(legacyParsed.conflicts).toEqual([]);

      // Verify item shape/content stability across repeated runs
      const repeat = await analyzeRequest({
        text: sample.text,
        disableAi: true,
      });
      const stripId = (items: typeof analysis.items) =>
        items.map(({ id: _id, ...rest }) => rest);
      expect(stripId(analysis.items)).toEqual(stripId(repeat.items));
    }

    const conflictedText =
      "We need a 5-page website. Actually, let's build 9 pages by June 15.";
    const initial = await analyzeRequest({
      text: conflictedText,
      disableAi: true,
    });
    expect(initial.conflicts.length).toBe(1);
    expect(initial.conflicts[0].kind).toBe("quantity");

    const updated = await updateAnalysisWithReply({
      originalText: conflictedText,
      replyText: "Budget is $4,000.",
      existingAnalysis: initial,
      disableAi: true,
    });
    expect(updated.conflicts).toEqual(initial.conflicts);
  });
});
