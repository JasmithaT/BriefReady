import {
  type Analysis,
  AnalysisSchema,
  type Item,
  type ItemSource,
  type ProjectType,
} from "../shared/schema.ts";
import {
  detectLanguage,
  WB_END,
  WB_START,
} from "../shared/language.ts";
import {
  computeQuestionSimilarity,
  detectQuestionIntent,
} from "../shared/questionDeduplicator.ts";
import { runAiExtraction } from "./llm.ts";
import {
  crossCheckAndFilterQuestions,
  isTentativeTimelineItem,
} from "./questionCrossChecker.ts";
import {
  buildMissingChecklistItems,
  buildResponsibilityFollowUpItems,
  detectProjectType,
  extractConfirmedFromRules,
  extractUnclearFromRules,
} from "./rulesEngine.ts";
import { detectConflicts } from "./conflictDetector.ts";
import { type CandidateItem, verifyAndFilterItems } from "./verifier.ts";

export interface AnalyzeOptions {
  text: string;
  projectType?: ProjectType;
  disableAi?: boolean;
}

export interface UpdateOptions {
  originalText: string;
  replyText: string;
  existingAnalysis: Analysis;
  disableAi?: boolean;
}

const CONCEPT_SYNONYMS: Array<[RegExp, string]> = [
  [new RegExp(`${WB_START}(?:web\\s+site|websites?)${WB_END}`, "giu"), "website"],
  [
    new RegExp(`${WB_START}(?:landing\\s+pages?|one-?pager|single\\s+page)${WB_END}`, "giu"),
    "landing page",
  ],
  [new RegExp(`${WB_START}(?:home\\s+page|homepage)${WB_END}`, "giu"), "homepage"],
  [
    new RegExp(`${WB_START}(?:e-?commerce\\s+store|online\\s+store|e-?commerce\\s+website)${WB_END}`, "giu"),
    "ecommerce store",
  ],
  [
    new RegExp(`${WB_START}(?:online\\s+booking|appointment\\s+booking|booking\\s+system|booking)${WB_END}`, "giu"),
    "booking system",
  ],
  [new RegExp(`${WB_START}(?:contact\\s+form|inquiry\\s+form)${WB_END}`, "giu"), "contact form"],
  [
    new RegExp(`${WB_START}(?:user\\s+login|login|authentication|user\\s+accounts?)${WB_END}`, "giu"),
    "authentication",
  ],
  [new RegExp(`${WB_START}(?:payments?|payment\\s+processing|checkout)${WB_END}`, "giu"), "payments"],
  [new RegExp(`${WB_START}(?:voice-?over|narration)${WB_END}`, "giu"), "voiceover"],
  [new RegExp(`${WB_START}(?:subtitles|captions)${WB_END}`, "giu"), "subtitles"],
  [new RegExp(`${WB_START}(?:brand\\s+identity|brand\\s+guidelines)${WB_END}`, "giu"), "brand guidelines"],
  [new RegExp(`${WB_START}(?:wordpress\\s+site|wordpress)${WB_END}`, "giu"), "wordpress"],
  [new RegExp(`${WB_START}(?:webflow\\s+site|webflow)${WB_END}`, "giu"), "webflow"],
  [new RegExp(`${WB_START}(?:shopify\\s+store|shopify)${WB_END}`, "giu"), "shopify"],
];

function stripItemPrefix(title: string): string {
  return title
    .replace(
      /^(?:Requested deliverable|Requested feature|Existing context|Constraint|Technical\/platform spec|Excluded from scope|Client responsibility|Assigned responsibility|Explicit quantity|Stated budget|Target date|Requested timeframe):\s*/i,
      ""
    )
    .trim();
}

export function normalizeConfirmedConcept(item: Pick<Item, "title" | "quote" | "category">): string {
  const raw = (item.quote || stripItemPrefix(item.title)).toLowerCase();
  let normalized = raw
    .replace(/^(?:a|an|the|new|our|my|this|their|existing|current|old)\s+/i, "")
    .replace(new RegExp(`${WB_START}(?:a|an|the|new|our|my|this|their)${WB_END}`, "giu"), " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [pattern, replacement] of CONCEPT_SYNONYMS) {
    normalized = normalized.replace(pattern, replacement);
  }

  // Strip trailing plural 's' for short nouns (except 'cms', 'ios', 'payments')
  normalized = normalized
    .split(" ")
    .map((w) => {
      if (
        w.length > 4 &&
        w.endsWith("s") &&
        !w.endsWith("ss") &&
        w !== "payments" &&
        w !== "captions" &&
        w !== "subtitles"
      ) {
        return w.slice(0, -1);
      }
      return w;
    })
    .join(" ")
    .trim();

  return normalized;
}

function isExistingContextItem(item: Pick<Item, "title">): boolean {
  return /^existing\s+(?:context|system|asset|integration):/i.test(
    item.title.trim()
  );
}

function spansOverlap(a: Item, b: Item): boolean {
  if (
    typeof a.start !== "number" ||
    typeof a.end !== "number" ||
    typeof b.start !== "number" ||
    typeof b.end !== "number" ||
    a.source === "client-reply" ||
    b.source === "client-reply"
  ) {
    return false;
  }
  return a.start < b.end && a.end > b.start;
}

function pickBetterConfirmedItem(existing: Item, incoming: Item): Item {
  // Prefer requested deliverable/feature over generic constraint/spec if overlapping
  // and prefer longer, more specific quotes (e.g. "a 5-page website" over "website")
  const existingQuoteLen = (existing.quote ?? "").length;
  const incomingQuoteLen = (incoming.quote ?? "").length;

  const existingIsExistingCtx = isExistingContextItem(existing);
  const incomingIsExistingCtx = isExistingContextItem(incoming);

  // If one is existing context and the other is a duplicate rule match on the same span, keep existing context!
  if (existingIsExistingCtx && !incomingIsExistingCtx && spansOverlap(existing, incoming)) {
    return existing;
  }
  if (incomingIsExistingCtx && !existingIsExistingCtx && spansOverlap(existing, incoming)) {
    return incoming;
  }

  // Prefer narrower clean deliverable noun for website deliverables so vague adjectives aren't included
  if (
    existing.category === "deliverable" &&
    incoming.category === "deliverable" &&
    /\b(?:website|web\s+site)\b/i.test(existing.quote ?? "") &&
    /\b(?:website|web\s+site)\b/i.test(incoming.quote ?? "")
  ) {
    if (incomingQuoteLen < existingQuoteLen) {
      return incoming;
    }
    return existing;
  }

  // Prefer rules or longer more descriptive quote if same concept
  if (incomingQuoteLen > existingQuoteLen + 3 && incoming.category === existing.category) {
    return incoming;
  }
  return existing;
}

export function narrowWebsiteDeliverableQuotes(
  sourceText: string,
  items: Item[]
): Item[] {
  return items.map((item) => {
    if (
      item.status !== "confirmed" ||
      item.category !== "deliverable" ||
      isExistingContextItem(item) ||
      !item.quote
    ) {
      return item;
    }
    if (/\be-?commerce\s+website\b/i.test(item.quote)) {
      return item;
    }
    const nounMatch = /\b(website|web\s+site)\b/i.exec(item.quote);
    if (!nounMatch) {
      return item;
    }
    const matchedNoun = nounMatch[1];
    if (item.quote.trim().toLowerCase() === matchedNoun.toLowerCase()) {
      return item;
    }
    const baseStart = typeof item.start === "number" ? item.start : 0;
    const adjustedStart = baseStart + nounMatch.index;
    const adjustedEnd = adjustedStart + matchedNoun.length;
    const exactSlice = sourceText.slice(adjustedStart, adjustedEnd);
    const verifiedExact =
      exactSlice.toLowerCase() === matchedNoun.toLowerCase()
        ? exactSlice
        : matchedNoun;

    return {
      ...item,
      title: `Requested deliverable: ${verifiedExact}`,
      quote: verifiedExact,
      start: exactSlice === verifiedExact ? adjustedStart : item.start,
      end: exactSlice === verifiedExact ? adjustedEnd : item.end,
    };
  });
}

function deduplicateVerifiedItems(items: Item[]): Item[] {
  const result: Item[] = [];

  for (const item of items) {
    if (item.status === "confirmed") {
      const concept = normalizeConfirmedConcept(item);
      const itemIsExisting = isExistingContextItem(item);
      const quoteLower = (item.quote ?? "").trim().toLowerCase();

      const matchIdx = result.findIndex((existing) => {
        if (existing.status !== "confirmed") return false;
        const existingIsExisting = isExistingContextItem(existing);
        const existingConcept = normalizeConfirmedConcept(existing);
        const existingQuote = (existing.quote ?? "").trim().toLowerCase();

        // 1. Exact duplicate quote or title in same role
        if (
          existingIsExisting === itemIsExisting &&
          ((existingQuote && existingQuote === quoteLower) ||
            existing.title.toLowerCase() === item.title.toLowerCase())
        ) {
          return true;
        }

        // 2. Repeated deliverable/feature concept (e.g. "a new website" + "the website",
        //    "online booking" + "booking system", "Stripe" + "payments")
        if (
          existingIsExisting === itemIsExisting &&
          concept.length >= 3 &&
          existingConcept === concept &&
          (existing.category === item.category ||
            (existing.category === "deliverable" && item.category === "constraint") ||
            (existing.category === "constraint" && item.category === "deliverable") ||
            (existing.category === "feature" && item.category === "constraint") ||
            (existing.category === "constraint" && item.category === "feature"))
        ) {
          return true;
        }

        // 3. Overlapping source spans (e.g. "currently have a WordPress website" vs "WordPress" / "website",
        //    or "Shopify store" vs "Shopify", or "5-page website" vs "5-page")
        if (spansOverlap(existing, item)) {
          // Only keep separate if one is scope quantity and the other is deliverable AND neither wraps the other
          const contains =
            (existing.start ?? 0) <= (item.start ?? 0) &&
            (existing.end ?? 0) >= (item.end ?? 0);
          const containedBy =
            (item.start ?? 0) <= (existing.start ?? 0) &&
            (item.end ?? 0) >= (existing.end ?? 0);
          if (contains || containedBy) {
            return true;
          }
        }

        return false;
      });

      if (matchIdx !== -1) {
        const chosen = pickBetterConfirmedItem(result[matchIdx], item);
        const dropped = chosen === result[matchIdx] ? item : result[matchIdx];
        // Preserve distinct evidence quote in note if it came from another sentence
        if (
          dropped.quote &&
          chosen.quote &&
          dropped.quote.toLowerCase() !== chosen.quote.toLowerCase() &&
          !chosen.quote.toLowerCase().includes(dropped.quote.toLowerCase()) &&
          !dropped.quote.toLowerCase().includes(chosen.quote.toLowerCase())
        ) {
          const extraNote = `Also referenced: "${dropped.quote}"`;
          chosen.note = chosen.note
            ? chosen.note.includes(dropped.quote)
              ? chosen.note
              : `${chosen.note} · ${extraNote}`
            : extraNote;
        }
        result[matchIdx] = chosen;
        continue;
      }

      result.push(item);
    } else if (item.status === "unclear") {
      const quoteLower = (item.quote ?? "").trim().toLowerCase();
      const existingIdx = result.findIndex((existing) => {
        if (existing.status !== "unclear") return false;
        // Keep distinct responsibility missing-detail follow-ups and ownership checks cleanly separate unless exact same title
        if (existing.title.toLowerCase() === item.title.toLowerCase()) {
          return true;
        }
        if ((existing.quote ?? "").trim().toLowerCase() === quoteLower) {
          return true;
        }
        if (spansOverlap(existing, item)) {
          return true;
        }
        return false;
      });
      if (existingIdx !== -1) {
        // Prefer tentative-timeline rule item over a generic vague-term date item on overlapping text
        if (
          isTentativeTimelineItem(item) &&
          !isTentativeTimelineItem(result[existingIdx])
        ) {
          result[existingIdx] = item;
        } else if (
          item.id.startsWith("resp-followup-") &&
          !result[existingIdx].id.startsWith("resp-followup-")
        ) {
          result[existingIdx] = item;
        }
        continue;
      }
      result.push(item);
    } else {
      const key = `${item.category}:${item.title.trim().toLowerCase()}`;
      const alreadyExists = result.some(
        (existing) =>
          existing.status === "missing" &&
          `${existing.category}:${existing.title.trim().toLowerCase()}` === key
      );
      if (alreadyExists) continue;

      // Avoid duplicating rule-based missing checklist items or unclear items when AI emits a semantic duplicate
      const itemIntent = detectQuestionIntent(item);
      const itemQuestion = (item.question ?? item.title).trim();
      const redundantMissing =
        item.source === "ai" &&
        result.some((existing) => {
          if (existing.status === "confirmed") return false;
          if (existing.status === "missing" && existing.category === item.category) {
            return true;
          }
          const existingIntent = detectQuestionIntent(existing);
          if (itemIntent && existingIntent && itemIntent === existingIntent) {
            return true;
          }
          const sim = computeQuestionSimilarity(
            itemQuestion,
            (existing.question ?? existing.title).trim()
          );
          return sim >= 0.56;
        });
      if (redundantMissing) continue;

      result.push(item);
    }
  }

  return result;
}

function sortItems(items: Item[]): Item[] {
  const statusRank: Record<Item["status"], number> = {
    confirmed: 0,
    unclear: 1,
    missing: 2,
  };

  return [...items].sort((a, b) => {
    const statusDiff = statusRank[a.status] - statusRank[b.status];
    if (statusDiff !== 0) return statusDiff;
    if (a.status === "confirmed" && b.status === "confirmed") {
      return (a.start ?? 0) - (b.start ?? 0);
    }
    const pA = a.priority ?? 2;
    const pB = b.priority ?? 2;
    return pA - pB;
  });
}

export async function analyzeRequest(
  options: AnalyzeOptions
): Promise<Analysis> {
  const { text, projectType: overrideType, disableAi } = options;
  const projectType = overrideType ?? detectProjectType(text);

  const ruleUnclear = extractUnclearFromRules(text, "rules");
  const ruleConfirmed = extractConfirmedFromRules(text, "rules");

  let aiCandidates: CandidateItem[] = [];
  let aiUsed = false;

  if (!disableAi) {
    const aiResult = await runAiExtraction(text, projectType, "ai");
    aiCandidates = aiResult.candidates;
    aiUsed = aiResult.aiUsed;
  }

  const aiConfirmedAndUnclear = aiCandidates.filter(
    (c) => c.status === "confirmed" || c.status === "unclear"
  );
  const aiMissing = aiCandidates.filter((c) => c.status === "missing");

  const { items: rawVerifiedEvidenceItems, rejectedCount } = verifyAndFilterItems(
    text,
    [...ruleConfirmed, ...ruleUnclear, ...aiConfirmedAndUnclear]
  );
  const verifiedEvidenceItems = narrowWebsiteDeliverableQuotes(
    text,
    rawVerifiedEvidenceItems
  );

  const verifiedConfirmed = verifiedEvidenceItems.filter(
    (i) => i.status === "confirmed"
  );
  const verifiedUnclear = verifiedEvidenceItems.filter(
    (i) => i.status === "unclear"
  );

  // Cross-check initial unclear items (especially AI-generated ones) against confirmed facts
  // before merging responsibility detail follow-ups so redundant AI items never shadow them
  const preCheckedUnclear = crossCheckAndFilterQuestions(text, [
    ...verifiedConfirmed,
    ...verifiedUnclear,
  ]).filter((i) => i.status === "unclear");

  // Generate tailored missing-detail follow-ups (format, quantity, delivery date)
  // for confirmed responsibilities
  const respFollowUpCandidates = buildResponsibilityFollowUpItems(
    verifiedConfirmed,
    text,
    "rules"
  );
  const { items: verifiedRespFollowUps } = verifyAndFilterItems(
    text,
    respFollowUpCandidates
  );

  const allUnclear = deduplicateVerifiedItems([
    ...preCheckedUnclear,
    ...verifiedRespFollowUps,
  ]);

  const ruleMissing = buildMissingChecklistItems(
    projectType,
    text,
    verifiedConfirmed,
    allUnclear
  );

  const { items: verifiedMissingItems } = verifyAndFilterItems(text, [
    ...ruleMissing,
    ...aiMissing,
  ]);

  // Remove AI missing items that duplicate a category already settled by confirmed items or rule missing items
  const confirmedCategories = new Set(verifiedConfirmed.map((i) => i.category));
  const filteredMissing = verifiedMissingItems.filter((item) => {
    if (item.source === "ai" && confirmedCategories.has(item.category)) {
      return false;
    }
    return true;
  });

  const combined = deduplicateVerifiedItems([
    ...verifiedConfirmed,
    ...allUnclear,
    ...filteredMissing,
  ]);

  const crossChecked = crossCheckAndFilterQuestions(text, combined);

  return AnalysisSchema.parse({
    projectType,
    language: detectLanguage(text),
    items: sortItems(crossChecked),
    rejectedCount,
    aiUsed,
    conflicts: detectConflicts(text),
  });
}

export async function updateAnalysisWithReply(
  options: UpdateOptions
): Promise<Analysis> {
  const { originalText, replyText, existingAnalysis, disableAi } = options;
  const projectType = existingAnalysis.projectType;
  const replySource: ItemSource = "client-reply";

  const ruleUnclearReply = extractUnclearFromRules(replyText, replySource);
  const ruleConfirmedReply = extractConfirmedFromRules(replyText, replySource);

  let aiCandidates: CandidateItem[] = [];
  let replyAiUsed = false;

  if (!disableAi) {
    const aiResult = await runAiExtraction(replyText, projectType, replySource);
    aiCandidates = aiResult.candidates.filter(
      (c) => c.status === "confirmed" || c.status === "unclear"
    );
    replyAiUsed = aiResult.aiUsed;
  }

  const { items: rawVerifiedReplyItems, rejectedCount: replyRejectedCount } =
    verifyAndFilterItems(replyText, [
      ...ruleConfirmedReply,
      ...ruleUnclearReply,
      ...aiCandidates,
    ]);
  const verifiedReplyItems = narrowWebsiteDeliverableQuotes(
    replyText,
    rawVerifiedReplyItems
  );

  const replyConfirmed = verifiedReplyItems.filter(
    (i) => i.status === "confirmed"
  );
  const replyUnclear = verifiedReplyItems.filter((i) => i.status === "unclear");

  const existingConfirmed = existingAnalysis.items.filter(
    (i) => i.status === "confirmed"
  );
  const mergedConfirmed = deduplicateVerifiedItems([
    ...existingConfirmed,
    ...replyConfirmed,
  ]);

  // If the client reply provided confirmed facts for a category (e.g. date, budget, scope, style),
  // clear earlier vague/unclear items in that resolved category, and re-evaluate responsibility follow-ups.
  const newlyConfirmedCategories = new Set(
    replyConfirmed.map((item) => item.category)
  );
  const existingUnclearRemaining = existingAnalysis.items.filter(
    (item) =>
      item.status === "unclear" &&
      !item.id.startsWith("resp-followup-") &&
      !newlyConfirmedCategories.has(item.category)
  );

  const combinedText = `${originalText}\n${replyText}`;

  const { items: recomputedRespFollowUps } = verifyAndFilterItems(
    combinedText,
    buildResponsibilityFollowUpItems(mergedConfirmed, combinedText, "rules")
  );

  const mergedUnclearPreCheck = crossCheckAndFilterQuestions(combinedText, [
    ...mergedConfirmed,
    ...existingUnclearRemaining,
    ...replyUnclear,
    ...recomputedRespFollowUps,
  ]).filter((i) => i.status === "unclear");

  const mergedUnclear = deduplicateVerifiedItems(mergedUnclearPreCheck);

  const recomputedMissingCandidates = buildMissingChecklistItems(
    projectType,
    combinedText,
    mergedConfirmed,
    mergedUnclear
  );
  const { items: recomputedMissing } = verifyAndFilterItems(
    combinedText,
    recomputedMissingCandidates
  );

  const combinedUpdated = deduplicateVerifiedItems([
    ...mergedConfirmed,
    ...mergedUnclear,
    ...recomputedMissing,
  ]);

  const finalItems = sortItems(
    crossCheckAndFilterQuestions(combinedText, combinedUpdated)
  );

  return AnalysisSchema.parse({
    projectType,
    language: detectLanguage(combinedText),
    items: finalItems,
    rejectedCount: existingAnalysis.rejectedCount + replyRejectedCount,
    aiUsed: existingAnalysis.aiUsed || replyAiUsed,
    conflicts: existingAnalysis.conflicts ?? [],
  });
}
