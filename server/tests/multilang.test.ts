import { describe, expect, it } from "vitest";
import {
  formatClientQuestionsEmail,
  formatDraftBriefMarkdown,
  SAMPLE_REQUESTS,
} from "../../client/src/utils/briefFormatter.ts";
import {
  detectLanguage,
  normalizeIndicDigits,
  translateQuestionToClientLanguage,
} from "../../shared/language.ts";
import { deduplicateClientQuestions } from "../../shared/questionDeduplicator.ts";
import { analyzeRequest } from "../pipeline.ts";
import { detectConflicts } from "../conflictDetector.ts";
import { hasMeaningfulContent, verifyQuoteAgainstText } from "../verifier.ts";
import { MULTILANG_CASES } from "./multilangCases.ts";

describe("Multilingual Support (Tamil, Hindi, Tanglish, Hinglish)", () => {
  it("handles all 20 mixed-language test cases with intact quote guard, language detection, and vague-term flagging", async () => {
    for (const tc of MULTILANG_CASES) {
      const analysis = await analyzeRequest({
        text: tc.text,
        disableAi: true,
      });

      expect(analysis.language).toBe(tc.expectedLanguage);
      if (tc.expectedProjectType) {
        expect(analysis.projectType).toBe(tc.expectedProjectType);
      }

      // Quote guard guarantee for every confirmed & unclear item
      const quotedItems = analysis.items.filter(
        (i) => i.status === "confirmed" || i.status === "unclear"
      );
      for (const item of quotedItems) {
        if (item.quote) {
          expect(typeof item.start).toBe("number");
          expect(typeof item.end).toBe("number");
          expect(item.start!).toBeGreaterThanOrEqual(0);
          expect(item.end!).toBeGreaterThan(item.start!);
          expect(item.end!).toBeLessThanOrEqual(tc.text.length);
          expect(
            tc.text.slice(item.start!, item.end!),
            `Quote mismatch on "${tc.id}" for "${item.quote}"`
          ).toBe(item.quote);
        }
      }

      // Every test case with vague wording must produce at least one unclear item with an exact quote
      const unclearQuotes = analysis.items
        .filter((i) => i.status === "unclear" && Boolean(i.quote))
        .map((i) => (i.quote ?? "").toLowerCase());
      expect(
        unclearQuotes.length,
        `Expected at least one unclear quote for "${tc.id}"`
      ).toBeGreaterThan(0);

      if (tc.expectedVagueQuotes.length > 0) {
        const matchedExpected = tc.expectedVagueQuotes.some((vq) =>
          unclearQuotes.some((uq) => uq.includes(vq.toLowerCase()))
        );
        expect(
          matchedExpected,
          `Expected one of ${JSON.stringify(tc.expectedVagueQuotes)} in ${JSON.stringify(unclearQuotes)} for "${tc.id}"`
        ).toBe(true);
      }

      // Missing decision checklist items must still be generated
      const missingItems = analysis.items.filter((i) => i.status === "missing");
      expect(missingItems.length).toBeGreaterThan(0);
    }
  });

  it('flags "seekiram", "romba", and "kammi" as Unclear with exact quotes on Tanglish request', async () => {
    const text = "Bro oru website venum, seekiram mudikanum, budget romba kammi.";
    const analysis = await analyzeRequest({ text, disableAi: true });

    expect(analysis.language).toBe("ta");
    expect(analysis.projectType).toBe("website");

    const unclear = analysis.items.filter((i) => i.status === "unclear");
    const quotes = unclear.map((i) => i.quote);

    expect(quotes).toContain("seekiram");
    expect(quotes).toContain("romba");
    expect(quotes).toContain("kammi");

    for (const item of unclear) {
      expect(text.slice(item.start!, item.end!)).toBe(item.quote);
    }
  });

  it("detects Devanagari-digit quantity conflicts with exact original substring offsets", async () => {
    const text = "मुझे ५ पेज की वेबसाइट चाहिए। असल में १० पेज चाहिए।";
    const conflicts = detectConflicts(text);

    expect(conflicts.length).toBe(1);
    expect(conflicts[0].kind).toBe("quantity");
    expect(conflicts[0].quotes[0].quote).toBe("५ पेज");
    expect(conflicts[0].quotes[1].quote).toBe("१० पेज");

    for (const q of conflicts[0].quotes) {
      expect(text.slice(q.start, q.end)).toBe(q.quote);
    }

    const analysis = await analyzeRequest({ text, disableAi: true });
    expect(analysis.language).toBe("hi");
    expect(analysis.conflicts.length).toBe(1);
  });

  it("treats Tamil-digit ranges like ௫-௧௦ பக்கங்கள் as unclear scope and never confirmed exact quantity", async () => {
    const text = "எங்களுக்கு ௫-௧௦ பக்கங்கள் கொண்ட வெப்சைட் வேண்டும்.";
    const analysis = await analyzeRequest({ text, disableAi: true });

    expect(analysis.language).toBe("ta");
    const confirmedQuantities = analysis.items.filter(
      (i) => i.status === "confirmed" && /explicit quantity/i.test(i.title)
    );
    expect(confirmedQuantities).toEqual([]);

    const rangeItem = analysis.items.find(
      (i) =>
        i.status === "unclear" &&
        i.category === "scope" &&
        (i.quote ?? "").includes("௫-௧௦")
    );
    expect(rangeItem).toBeDefined();
    expect(text.slice(rangeItem!.start!, rangeItem!.end!)).toBe(rangeItem!.quote);
  });

  it("protects verifier against Unicode combining marks, length-changing lowercase, and Indic meaningful content checks", () => {
    expect(hasMeaningfulContent("சீக்கிரம்")).toBe(true);
    expect(hasMeaningfulContent("वेबसाइट")).toBe(true);
    expect(hasMeaningfulContent("... !!! ---")).toBe(false);

    // Character 'İ' expands from 1 UTF-16 code unit to 2 ('i' + combining dot) under .toLowerCase()
    const turkishSource = "İSTANBUL website contact form please.";
    const match = verifyQuoteAgainstText(turkishSource, "contact form");
    expect(match).not.toBeNull();
    expect(turkishSource.slice(match!.start, match!.end)).toBe("contact form");

    // Step 3 whitespace collapse with prefix expansion
    const collapsedMatch = verifyQuoteAgainstText(
      "İSTANBUL   website   contact\nform  please.",
      "contact form"
    );
    expect(collapsedMatch).not.toBeNull();
    expect(
      "İSTANBUL   website   contact\nform  please.".slice(
        collapsedMatch!.start,
        collapsedMatch!.end
      )
    ).toBe("contact\nform");

    expect(normalizeIndicDigits("₹௧௫௦௦௦ और ₹२५०००")).toBe("₹15000 और ₹25000");
  });

  it("generates template-based bilingual client questions when requested and keeps English output untouched by default", async () => {
    const text = "Bro oru website venum, seekiram mudikanum, budget romba kammi.";
    const analysis = await analyzeRequest({ text, disableAi: true });
    const deduped = deduplicateClientQuestions(analysis.items, analysis.projectType);

    expect(deduped.length).toBeGreaterThan(0);

    const englishOnlyEmail = formatClientQuestionsEmail(
      deduped,
      undefined,
      analysis.projectType,
      undefined,
      "en"
    );
    const bilingualEmail = formatClientQuestionsEmail(
      deduped,
      undefined,
      analysis.projectType,
      undefined,
      "ta"
    );

    expect(/[\u0B80-\u0BFF]/.test(englishOnlyEmail)).toBe(false);
    expect(/[\u0B80-\u0BFF]/.test(bilingualEmail)).toBe(true);
    expect(bilingualEmail).toContain(
      translateQuestionToClientLanguage(deduped[0], "ta")
    );
  });

  it("completes 4,000-character Tamil and Devanagari requests within 2 seconds without backtracking", async () => {
    const tamilChunk =
      "எங்களுக்கு ௫ பக்கங்கள் கொண்ட நல்ல வெப்சைட் சீக்கிரம் வேண்டும், பட்ஜெட் ₹௨௦௦௦௦. ";
    const hindiChunk =
      "मुझे ५ पेज की अच्छी वेबसाइट जल्दी बनवानी है। बजट ₹२५००० है। ";
    const longText = (tamilChunk + hindiChunk).repeat(32).slice(0, 4000);

    expect(detectLanguage(longText)).toBe("mixed");

    const startedAt = performance.now();
    const analysis = await analyzeRequest({ text: longText, disableAi: true });
    const elapsedMs = performance.now() - startedAt;

    expect(elapsedMs).toBeLessThan(2000);
    for (const item of analysis.items) {
      if (item.quote && typeof item.start === "number" && typeof item.end === "number") {
        expect(longText.slice(item.start, item.end)).toBe(item.quote);
      }
    }
  });

  it("keeps English-only requests identical in language, extracted items, brief text, and questions", async () => {
    for (const sample of SAMPLE_REQUESTS) {
      const analysis = await analyzeRequest({ text: sample.text, disableAi: true });
      expect(analysis.language).toBe("en");

      // Re-run and compare normalized structure (excluding random id suffix)
      const repeat = await analyzeRequest({ text: sample.text, disableAi: true });
      const stripId = (items: typeof analysis.items) =>
        items.map(({ id: _id, ...rest }) => rest);
      expect(stripId(analysis.items)).toEqual(stripId(repeat.items));

      // English brief and questions match existing behavior identically
      const brief = formatDraftBriefMarkdown(analysis, [], sample.text);
      expect(brief).toContain("## Original Client Request");
      expect(brief).toContain(sample.text);

      const qDefault = formatClientQuestionsEmail(
        analysis.items,
        undefined,
        analysis.projectType
      );
      const qEn = formatClientQuestionsEmail(
        analysis.items,
        undefined,
        analysis.projectType,
        undefined,
        "en"
      );
      expect(qDefault).toBe(qEn);
      expect(/[\u0B80-\u0BFF\u0900-\u097F]/.test(qDefault)).toBe(false);
    }
  });

  it('flags "Acchi" and "simple" on "Acchi si simple site chahiye" and "achhe" on "Mujhe achhe designs chahiye"', async () => {
    const req1 = "Acchi si simple site chahiye";
    const a1 = await analyzeRequest({ text: req1, disableAi: true });
    expect(a1.language).toBe("hi");
    const unclear1 = a1.items.filter((i) => i.status === "unclear");
    expect(unclear1.map((i) => i.quote)).toContain("Acchi");
    expect(unclear1.map((i) => i.quote)).toContain("simple");
    for (const item of unclear1) {
      expect(req1.slice(item.start!, item.end!)).toBe(item.quote);
    }

    const req2 = "Mujhe achhe designs chahiye";
    const a2 = await analyzeRequest({ text: req2, disableAi: true });
    expect(a2.language).toBe("hi");
    const unclear2 = a2.items.filter((i) => i.status === "unclear");
    expect(unclear2.map((i) => i.quote)).toContain("achhe");
    for (const item of unclear2) {
      expect(req2.slice(item.start!, item.end!)).toBe(item.quote);
    }
  });

  it("flags Hinglish gender, plural, and spelling variants with exact quotes and existing questions", async () => {
    const cases: Array<{ text: string; expectedQuotes: string[] }> = [
      {
        text: "Mujhe saste price mein bada website aur chhoti app chahiye.",
        expectedQuotes: ["saste", "bada", "chhoti"],
      },
      {
        text: "Hamare badi company ke liye thode bade changes aur chhote banners kum budget mein chahiye.",
        expectedQuotes: ["badi", "thode", "bade", "chhote", "kum"],
      },
      {
        text: "Mujhe acche, achhi, achi aur ache designs chahiye.",
        expectedQuotes: ["acche", "achhi", "achi", "ache"],
      },
    ];

    for (const tc of cases) {
      const analysis = await analyzeRequest({ text: tc.text, disableAi: true });
      const unclear = analysis.items.filter((i) => i.status === "unclear");
      const quotes = unclear.map((i) => i.quote);
      for (const expected of tc.expectedQuotes) {
        expect(quotes).toContain(expected);
      }
      for (const item of unclear) {
        if (item.quote) {
          expect(tc.text.slice(item.start!, item.end!)).toBe(item.quote);
        }
      }
    }
  });

  it('does not flag English "ache" ("I have an ache") or "ache"/"acha" inside longer English words', async () => {
    const englishSamples = [
      "I have an ache.",
      "Need a clinic website because I have a headache and stomachache with no attachment.",
      "Build a searchable website for our researchable medical archive by May 10 with $2,000 budget.",
    ];

    for (const text of englishSamples) {
      const analysis = await analyzeRequest({ text, disableAi: true });
      expect(analysis.language).toBe("en");
      const quotesLower = analysis.items
        .filter((i) => i.status === "unclear" && Boolean(i.quote))
        .map((i) => i.quote!.toLowerCase());
      expect(quotesLower).not.toContain("ache");
      expect(quotesLower).not.toContain("acha");
      expect(quotesLower).not.toContain("bade");
    }
  });
});
