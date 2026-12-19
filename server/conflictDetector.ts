import {
  normalizeIndicDigits,
  WB_END,
  WB_START,
} from "../shared/language.ts";
import type { Conflict, ConflictKind, ConflictQuote } from "../shared/schema.ts";

interface SentenceSpan {
  index: number;
  start: number;
  end: number;
  text: string;
}

interface TextRange {
  start: number;
  end: number;
}

const ABBREVIATION_ENDINGS =
  /(?:e\.g|i\.e|etc|vs|approx|fig|no|rs|mr|mrs|ms|dr|jr|sr|st)$/i;

const DIGIT_CLASS = "[0-9\\u0966-\\u096F\\u0BE6-\\u0BEF]";

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const NUMBER_WORD_PATTERN = Object.keys(NUMBER_WORDS).join("|");
const NUM_TOKEN_SOURCE = `(?:${DIGIT_CLASS}+(?:\\.${DIGIT_CLASS}+)?|${WB_START}(?:${NUMBER_WORD_PATTERN})${WB_END})`;

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const MONTH_NAMES_SOURCE =
  "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";

function splitSentencesWithOffsets(text: string): SentenceSpan[] {
  const sentences: SentenceSpan[] = [];
  let rawStart = 0;

  const pushSlice = (endIdx: number) => {
    let s = rawStart;
    let e = endIdx;
    while (s < e && /\s/.test(text[s])) s++;
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e > s) {
      sentences.push({
        index: sentences.length,
        start: s,
        end: e,
        text: text.slice(s, e),
      });
    }
    rawStart = endIdx;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] ?? "";
    const prev = i > 0 ? text[i - 1] : "";

    if (ch === "\n") {
      pushSlice(i);
      rawStart = i + 1;
      continue;
    }

    if (ch === ";" || ch === "!" || ch === "?" || ch === "\u0964" || ch === "\u0965") {
      if (
        i + 1 >= text.length ||
        /\s/.test(next) ||
        ch === ";" ||
        ch === "\u0964" ||
        ch === "\u0965"
      ) {
        pushSlice(i + 1);
        rawStart = i + 1;
      }
      continue;
    }

    if (ch === ".") {
      // Do not split decimal numbers like 1.5 or 2.5k
      if (/\d/.test(normalizeIndicDigits(prev)) && /\d/.test(normalizeIndicDigits(next))) {
        continue;
      }
      // Do not split abbreviations like e.g., i.e., etc., Rs., Dr.
      const beforeDot = text.slice(Math.max(0, i - 10), i);
      if (ABBREVIATION_ENDINGS.test(beforeDot)) {
        continue;
      }
      // Handle ellipsis "..." by splitting at the last dot
      if (next === ".") {
        continue;
      }
      if (i + 1 >= text.length || /\s/.test(next)) {
        pushSlice(i + 1);
        rawStart = i + 1;
      }
    }
  }

  if (rawStart < text.length) {
    pushSlice(text.length);
  }

  return sentences;
}

function parseNumberValue(token: string): number | null {
  const lower = normalizeIndicDigits(token.trim()).toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(lower)) {
    const parsed = Number(lower);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (lower in NUMBER_WORDS) {
    return NUMBER_WORDS[lower];
  }
  return null;
}

function overlapsAnyRange(
  start: number,
  end: number,
  ranges: TextRange[]
): boolean {
  return ranges.some((r) => start < r.end && end > r.start);
}

function collectRangeSpans(sentenceText: string, patterns: RegExp[]): TextRange[] {
  const spans: TextRange[] = [];
  for (const baseRegex of patterns) {
    const regex = new RegExp(baseRegex.source, baseRegex.flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(sentenceText)) !== null) {
      spans.push({ start: m.index, end: m.index + m[0].length });
    }
  }
  return spans;
}

function makeVerifiedQuote(
  fullText: string,
  absStart: number,
  absEnd: number
): ConflictQuote | null {
  if (absStart < 0 || absEnd <= absStart || absEnd > fullText.length) {
    return null;
  }
  let s = absStart;
  let e = absEnd;
  while (s < e && /\s/.test(fullText[s])) s++;
  while (e > s && /\s/.test(fullText[e - 1])) e--;
  if (e <= s) return null;
  const quote = fullText.slice(s, e);
  if (fullText.slice(s, e) !== quote) return null;
  return { quote, start: s, end: e };
}

function buildConflict(
  fullText: string,
  id: string,
  kind: ConflictKind,
  title: string,
  quoteA: ConflictQuote | null,
  quoteB: ConflictQuote | null,
  question: string
): Conflict | null {
  if (!quoteA || !quoteB) return null;
  if (
    fullText.slice(quoteA.start, quoteA.end) !== quoteA.quote ||
    fullText.slice(quoteB.start, quoteB.end) !== quoteB.quote
  ) {
    return null;
  }
  return {
    id,
    kind,
    title,
    quotes: [quoteA, quoteB],
    question,
    priority: 1,
    source: "rules",
  };
}

// ============================================================================
// 1. QUANTITY CONFLICT DETECTOR
// ============================================================================

interface QuantityMatch {
  sentenceIndex: number;
  unitGroup: string;
  unitLabel: string;
  normalizedValue: number;
  quote: ConflictQuote;
}

const QUANTITY_UNIT_SPECS: Array<{
  unitGroup: string;
  unitLabel: string;
  unitRegex: string;
  multiplier: number;
}> = [
  {
    unitGroup: "page",
    unitLabel: "pages",
    unitRegex: "pages?|பக்கங்கள்|பக்கம்|பக்க|पेज(?:ों)?|पन्नों|पन्ने|पन्ना",
    multiplier: 1,
  },
  {
    unitGroup: "revision",
    unitLabel: "revisions",
    unitRegex:
      "(?:rounds?\\s+of\\s+(?:edits?|revisions?)|edit\\s+rounds?|revisions?|திருத்தங்கள்|திருத்தம்|रिवीजन|बदलाव)",
    multiplier: 1,
  },
  {
    unitGroup: "logo",
    unitLabel: "logos",
    unitRegex: "logos?|லோகோ(?:க்கள்)?|लोगो",
    multiplier: 1,
  },
  {
    unitGroup: "video",
    unitLabel: "videos",
    unitRegex: "videos?|வீடியோ(?:க்கள்)?|वीडियो",
    multiplier: 1,
  },
  {
    unitGroup: "screen",
    unitLabel: "screens",
    unitRegex: "screens?|திரைகள்|திரை|स्क्रीन",
    multiplier: 1,
  },
  {
    unitGroup: "post",
    unitLabel: "posts",
    unitRegex: "(?:blog\\s+)?posts?|பதிவுகள்|பதிவு|पोस्ट",
    multiplier: 1,
  },
  {
    unitGroup: "section",
    unitLabel: "sections",
    unitRegex: "sections?|பிரிவுகள்|பிரிவு|सेक्शन",
    multiplier: 1,
  },
  {
    unitGroup: "concept",
    unitLabel: "concepts",
    unitRegex: "concepts?",
    multiplier: 1,
  },
  {
    unitGroup: "duration-seconds",
    unitLabel: "video length",
    unitRegex: "seconds?|secs?|வினாடிகள்|வினாடி|सेकंड",
    multiplier: 1,
  },
  {
    unitGroup: "duration-seconds",
    unitLabel: "video length",
    unitRegex: "minutes?|mins?|நிமிடங்கள்|நிமிடம்|मिनट",
    multiplier: 60,
  },
];

const ALL_QUANTITY_UNITS =
  "pages?|பக்கங்கள்|பக்கம்|பக்க|पेज(?:ों)?|पन्नों|पन्ने|पन्ना|rounds?\\s+of\\s+(?:edits?|revisions?)|edit\\s+rounds?|revisions?|திருத்தங்கள்|திருத்தம்|रिवीजन|बदलाव|logos?|லோகோ(?:க்கள்)?|लोगो|videos?|வீடியோ(?:க்கள்)?|वीडियो|screens?|திரைகள்|திரை|स्क्रीन|(?:blog\\s+)?posts?|பதிவுகள்|பதிவு|पोस्ट|sections?|பிரிவுகள்|பிரிவு|सेक्शन|concepts?|seconds?|secs?|வினாடிகள்|வினாடி|सेकंड|minutes?|mins?|நிமிடங்கள்|நிமிடம்|मिनट";

const QUANTITY_RANGE_PATTERNS: RegExp[] = [
  new RegExp(
    `${NUM_TOKEN_SOURCE}\\s*(?:-|–|—|to|or|\\/)\\s*${NUM_TOKEN_SOURCE}[-\\s]+(?:${ALL_QUANTITY_UNITS})${WB_END}`,
    "giu"
  ),
  new RegExp(
    `${WB_START}between\\s+${NUM_TOKEN_SOURCE}\\s+and\\s+${NUM_TOKEN_SOURCE}[-\\s]+(?:${ALL_QUANTITY_UNITS})${WB_END}`,
    "giu"
  ),
  new RegExp(
    `${NUM_TOKEN_SOURCE}[-\\s]+(?:${ALL_QUANTITY_UNITS})\\s*(?:to|or|-|–)\\s*${NUM_TOKEN_SOURCE}[-\\s]+(?:${ALL_QUANTITY_UNITS})${WB_END}`,
    "giu"
  ),
];

function detectQuantityConflicts(
  fullText: string,
  sentences: SentenceSpan[]
): Conflict[] {
  const matchesByGroup = new Map<string, QuantityMatch[]>();

  for (const sentence of sentences) {
    const rangeSpans = collectRangeSpans(
      sentence.text,
      QUANTITY_RANGE_PATTERNS
    );

    for (const spec of QUANTITY_UNIT_SPECS) {
      const regex = new RegExp(
        `${WB_START}(${NUM_TOKEN_SOURCE})(?:-|–|\\s+)(${spec.unitRegex})${WB_END}`,
        "giu"
      );
      let m: RegExpExecArray | null;
      while ((m = regex.exec(sentence.text)) !== null) {
        const localStart = m.index;
        const localEnd = localStart + m[0].length;
        if (overlapsAnyRange(localStart, localEnd, rangeSpans)) {
          continue;
        }
        const rawVal = parseNumberValue(m[1]);
        if (rawVal === null || rawVal <= 0) continue;

        const quote = makeVerifiedQuote(
          fullText,
          sentence.start + localStart,
          sentence.start + localEnd
        );
        if (!quote) continue;

        const list = matchesByGroup.get(spec.unitGroup) ?? [];
        list.push({
          sentenceIndex: sentence.index,
          unitGroup: spec.unitGroup,
          unitLabel: spec.unitLabel,
          normalizedValue: rawVal * spec.multiplier,
          quote,
        });
        matchesByGroup.set(spec.unitGroup, list);
      }
    }
  }

  const conflicts: Conflict[] = [];
  let counter = 1;

  for (const [unitGroup, list] of matchesByGroup.entries()) {
    const first = list[0];
    if (!first) continue;

    // Look for a match in a different sentence with a different normalized count
    const differing = list.find(
      (cand) =>
        cand.sentenceIndex !== first.sentenceIndex &&
        cand.normalizedValue !== first.normalizedValue
    );
    if (!differing) continue;

    const unitDesc =
      unitGroup === "duration-seconds"
        ? "duration"
        : first.unitLabel;

    const conflict = buildConflict(
      fullText,
      `conflict-quantity-${counter++}`,
      "quantity",
      `Conflicting ${unitDesc}: "${first.quote.quote}" vs "${differing.quote.quote}"`,
      first.quote,
      differing.quote,
      `You mentioned both "${first.quote.quote}" and "${differing.quote.quote}" for ${first.unitLabel} — which number should we plan for?`
    );
    if (conflict) conflicts.push(conflict);
  }

  return conflicts;
}

// ============================================================================
// 2. DEADLINE CONFLICT DETECTOR
// ============================================================================

interface DeadlineMatch {
  sentenceIndex: number;
  normKey: string;
  quote: ConflictQuote;
}

const DEADLINE_CUE_REGEX =
  /\b(?:by|before|due|deadline|launch|launching|go\s+live|live|deliver|delivery|finish|complete|completed|turnaround|ready|timeline|timeframe|within|ship|need\s+(?:it|this|them)|target(?:ing)?)\b/i;

const DEADLINE_RANGE_PATTERNS: RegExp[] = [
  /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*(?:or|to|-|–|—)\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/gi,
  new RegExp(
    `\\b(?:${MONTH_NAMES_SOURCE})\\s+\\d{1,2}(?:st|nd|rd|th)?\\s*(?:-|–|—|to|or)\\s*(?:(?:${MONTH_NAMES_SOURCE})\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\b`,
    "gi"
  ),
  new RegExp(
    `\\b${NUM_TOKEN_SOURCE}\\s*(?:-|–|—|to|or)\\s*${NUM_TOKEN_SOURCE}\\s+(?:business\\s+|working\\s+)?(?:hours?|days?|weeks?|months?)\\b`,
    "gi"
  ),
  new RegExp(
    `\\bbetween\\s+${NUM_TOKEN_SOURCE}\\s+and\\s+${NUM_TOKEN_SOURCE}\\s+(?:business\\s+|working\\s+)?(?:hours?|days?|weeks?|months?)\\b`,
    "gi"
  ),
];

function extractDeadlineMatchesFromSentence(
  fullText: string,
  sentence: SentenceSpan
): DeadlineMatch[] {
  if (!DEADLINE_CUE_REGEX.test(sentence.text)) {
    return [];
  }

  const rangeSpans = collectRangeSpans(
    sentence.text,
    DEADLINE_RANGE_PATTERNS
  );
  const matches: DeadlineMatch[] = [];
  const occupiedLocal: TextRange[] = [];

  const tryAdd = (localStart: number, localEnd: number, normKey: string) => {
    if (
      overlapsAnyRange(localStart, localEnd, rangeSpans) ||
      overlapsAnyRange(localStart, localEnd, occupiedLocal)
    ) {
      return;
    }
    const quote = makeVerifiedQuote(
      fullText,
      sentence.start + localStart,
      sentence.start + localEnd
    );
    if (!quote) return;
    occupiedLocal.push({ start: localStart, end: localEnd });
    matches.push({ sentenceIndex: sentence.index, normKey, quote });
  };

  // A. Month Day (e.g. "June 15", "Jun 15th", "June 15, 2026")
  const monthDayRegex = new RegExp(
    `\\b(${MONTH_NAMES_SOURCE})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`,
    "gi"
  );
  let m: RegExpExecArray | null;
  while ((m = monthDayRegex.exec(sentence.text)) !== null) {
    const month = MONTH_INDEX[m[1].toLowerCase()];
    const day = Number(m[2]);
    if (month === undefined || day < 1 || day > 31) continue;
    const year = m[3] ? `-${m[3]}` : "";
    tryAdd(m.index, m.index + m[0].length, `cal:${month}-${day}${year}`);
  }

  // B. Day Month (e.g. "15 June", "15th of June")
  const dayMonthRegex = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${MONTH_NAMES_SOURCE})(?:,?\\s+(\\d{4}))?\\b`,
    "gi"
  );
  while ((m = dayMonthRegex.exec(sentence.text)) !== null) {
    const day = Number(m[1]);
    const month = MONTH_INDEX[m[2].toLowerCase()];
    if (month === undefined || day < 1 || day > 31) continue;
    const year = m[3] ? `-${m[3]}` : "";
    tryAdd(m.index, m.index + m[0].length, `cal:${month}-${day}${year}`);
  }

  // C. ISO YYYY-MM-DD
  const isoRegex = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
  while ((m = isoRegex.exec(sentence.text)) !== null) {
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    tryAdd(m.index, m.index + m[0].length, `cal:${month}-${day}-${m[1]}`);
  }

  // D. Slash date MM/DD(/YYYY)
  const slashRegex = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
  while ((m = slashRegex.exec(sentence.text)) !== null) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 31 || b > 31) continue;
    const year = m[3] ? `-${m[3]}` : "";
    tryAdd(m.index, m.index + m[0].length, `slash:${a}/${b}${year}`);
  }

  // E. Quarter (e.g. "Q2", "Q4 2026")
  const quarterRegex = /\b(Q[1-4])(?:\s+(\d{4}))?\b/gi;
  while ((m = quarterRegex.exec(sentence.text)) !== null) {
    const q = m[1].toUpperCase();
    const yr = m[2] ? `-${m[2]}` : "";
    tryAdd(m.index, m.index + m[0].length, `q:${q}${yr}`);
  }

  // F. Weekday (e.g. "Friday", "next Monday", "this Wednesday")
  const weekdayRegex =
    /\b(?:(this|next)\s+)?(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/gi;
  while ((m = weekdayRegex.exec(sentence.text)) !== null) {
    const modifier = m[1] ? `${m[1].toLowerCase()}-` : "";
    const day = m[2].toLowerCase();
    tryAdd(m.index, m.index + m[0].length, `wd:${modifier}${day}`);
  }

  // G. Standalone Capitalized Month after deadline prep (e.g. "by May", "launch in July")
  // Note: case-sensitive to never match modal verb "may"
  const monthOnlyRegex =
    /\b(?:by|before|in|until|for)\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/g;
  while ((m = monthOnlyRegex.exec(sentence.text)) !== null) {
    const monthIdx = MONTH_INDEX[m[1].toLowerCase()];
    if (monthIdx === undefined) continue;
    const monthLocalStart = m.index + m[0].lastIndexOf(m[1]);
    tryAdd(
      monthLocalStart,
      monthLocalStart + m[1].length,
      `mon:${monthIdx}`
    );
  }

  // H. Relative duration (hours/days/weeks/months — excludes seconds/minutes)
  const durationRegex = new RegExp(
    `\\b(?:(?:within|in)\\s+)?(${NUM_TOKEN_SOURCE})\\s+(?:business\\s+|working\\s+)?(hours?|days?|weeks?|months?)\\b`,
    "gi"
  );
  while ((m = durationRegex.exec(sentence.text)) !== null) {
    const num = parseNumberValue(m[1]);
    if (num === null || num <= 0) continue;
    const unitRaw = m[2].toLowerCase();
    const mult = unitRaw.startsWith("hour")
      ? 1
      : unitRaw.startsWith("day")
        ? 24
        : unitRaw.startsWith("week")
          ? 24 * 7
          : 24 * 30;
    tryAdd(m.index, m.index + m[0].length, `dur:${Math.round(num * mult)}`);
  }

  return matches;
}

function detectDeadlineConflicts(
  fullText: string,
  sentences: SentenceSpan[]
): Conflict[] {
  const allMatches: DeadlineMatch[] = [];
  for (const sentence of sentences) {
    allMatches.push(...extractDeadlineMatchesFromSentence(fullText, sentence));
  }

  if (allMatches.length < 2) return [];

  const first = allMatches[0];
  const differing = allMatches.find(
    (cand) =>
      cand.sentenceIndex !== first.sentenceIndex &&
      cand.normKey !== first.normKey
  );
  if (!differing) return [];

  const conflict = buildConflict(
    fullText,
    "conflict-deadline-1",
    "deadline",
    `Conflicting deadline: "${first.quote.quote}" vs "${differing.quote.quote}"`,
    first.quote,
    differing.quote,
    `You stated both "${first.quote.quote}" and "${differing.quote.quote}" — which timing applies?`
  );

  return conflict ? [conflict] : [];
}

// ============================================================================
// 3. BUDGET CONFLICT DETECTOR
// ============================================================================

interface BudgetMatch {
  sentenceIndex: number;
  currency: string;
  amount: number;
  quote: ConflictQuote;
}

const BUDGET_CUE_REGEX = new RegExp(
  `${WB_START}(?:budget|budgets|cost|costs|pay|paying|spend|spending|max|maximum|up\\s+to|cap|capped|price|pricing|fee|fees|rate|allocated|afford|total|बजट|பட்ஜெட்|खर्च|செலவு)${WB_END}`,
  "iu"
);

const BUDGET_DIGIT_NUM = `${DIGIT_CLASS}[${DIGIT_CLASS.slice(1, -1)},]*(?:\\.${DIGIT_CLASS}{1,2})?`;

const BUDGET_UNIT_SOURCE = "(?:lakhs?|lacs?|crores?|thousand|million|k|m)";

const BUDGET_RANGE_PATTERNS: RegExp[] = [
  new RegExp(
    `(?:[$£€₹]|Rs\\.?|INR|USD|EUR|GBP|ரூ\\.?|ரூபாய்|रुपये|रुपए)\\s*${BUDGET_DIGIT_NUM}(?:\\s*${BUDGET_UNIT_SOURCE}${WB_END})?\\s*(?:-|–|—|to|or)\\s*(?:[$£€₹]|Rs\\.?|INR|USD|EUR|GBP|ரூ\\.?|ரூபாய்|रुपये|रुपए)?\\s*${BUDGET_DIGIT_NUM}(?:\\s*${BUDGET_UNIT_SOURCE}${WB_END})?`,
    "giu"
  ),
  new RegExp(
    `${WB_START}between\\s+(?:[$£€₹]|Rs\\.?|INR|USD|EUR|GBP)?\\s*${BUDGET_DIGIT_NUM}(?:\\s*${BUDGET_UNIT_SOURCE}${WB_END})?\\s+and\\s+(?:[$£€₹]|Rs\\.?|INR|USD|EUR|GBP)?\\s*${BUDGET_DIGIT_NUM}(?:\\s*${BUDGET_UNIT_SOURCE}${WB_END})?`,
    "giu"
  ),
  new RegExp(
    `${WB_START}${BUDGET_DIGIT_NUM}\\s*${BUDGET_UNIT_SOURCE}\\s*(?:-|–|—|to|or)\\s*${BUDGET_DIGIT_NUM}\\s*${BUDGET_UNIT_SOURCE}${WB_END}`,
    "giu"
  ),
];

function inferCurrencyFamily(raw: string): string {
  if (
    new RegExp(
      `(?:₹|${WB_START}(?:rs\\.?|inr|lakhs?|lacs?|crores?|rupees?|ரூ\\.?|ரூபாய்|रुपये|रुपए)${WB_END})`,
      "iu"
    ).test(raw)
  ) {
    return "INR";
  }
  if (/£|\bgbp\b/i.test(raw)) return "GBP";
  if (/€|\beur\b/i.test(raw)) return "EUR";
  if (/\$|\busd\b|\bdollars?\b/i.test(raw)) return "USD";
  return "GENERIC";
}

function parseMonetaryAmount(raw: string): number | null {
  const norm = normalizeIndicDigits(raw);
  const numMatch = /\d[\d,]*(?:\.\d{1,2})?/.exec(norm);
  if (!numMatch) return null;
  const base = Number(numMatch[0].replace(/,/g, ""));
  if (!Number.isFinite(base) || base <= 0) return null;

  if (/\d(?:\.\d+)?\s*(?:crores?)\b/i.test(norm)) {
    return Math.round(base * 10_000_000);
  }
  if (/\d(?:\.\d+)?\s*(?:lakhs?|lacs?)\b/i.test(norm)) {
    return Math.round(base * 100_000);
  }
  if (/\d(?:\.\d+)?\s*(?:million|m)\b/i.test(norm)) {
    return Math.round(base * 1_000_000);
  }
  if (/\d(?:\.\d+)?\s*(?:thousand|k)\b/i.test(norm)) {
    return Math.round(base * 1_000);
  }
  return base;
}

function detectBudgetConflicts(
  fullText: string,
  sentences: SentenceSpan[]
): Conflict[] {
  const matches: BudgetMatch[] = [];

  for (const sentence of sentences) {
    if (!BUDGET_CUE_REGEX.test(sentence.text)) continue;

    const rangeSpans = collectRangeSpans(sentence.text, BUDGET_RANGE_PATTERNS);
    const amountRegex = new RegExp(
      `(?:(?:[$£€₹]|Rs\\.?|INR|USD|EUR|GBP|ரூ\\.?|ரூபாய்|रुपये|रुपए)\\s*${BUDGET_DIGIT_NUM}(?:\\s*${BUDGET_UNIT_SOURCE}${WB_END})?|${WB_START}${BUDGET_DIGIT_NUM}\\s*(?:${BUDGET_UNIT_SOURCE}|USD|INR|EUR|GBP|Rs\\.?|dollars?|rupees?|ரூ\\.?|ரூபாய்|रुपये|रुपए)${WB_END})`,
      "giu"
    );

    let m: RegExpExecArray | null;
    while ((m = amountRegex.exec(sentence.text)) !== null) {
      const localStart = m.index;
      const localEnd = localStart + m[0].length;
      if (overlapsAnyRange(localStart, localEnd, rangeSpans)) {
        continue;
      }
      const amount = parseMonetaryAmount(m[0]);
      if (amount === null) continue;
      const quote = makeVerifiedQuote(
        fullText,
        sentence.start + localStart,
        sentence.start + localEnd
      );
      if (!quote) continue;

      matches.push({
        sentenceIndex: sentence.index,
        currency: inferCurrencyFamily(m[0]),
        amount,
        quote,
      });
    }
  }

  if (matches.length < 2) return [];

  const first = matches[0];
  const differing = matches.find(
    (cand) =>
      cand.sentenceIndex !== first.sentenceIndex &&
      cand.amount !== first.amount &&
      (cand.currency === first.currency ||
        cand.currency === "GENERIC" ||
        first.currency === "GENERIC")
  );
  if (!differing) return [];

  const conflict = buildConflict(
    fullText,
    "conflict-budget-1",
    "budget",
    `Conflicting amount: "${first.quote.quote}" vs "${differing.quote.quote}"`,
    first.quote,
    differing.quote,
    `You stated both "${first.quote.quote}" and "${differing.quote.quote}" — which amount applies?`
  );

  return conflict ? [conflict] : [];
}

// ============================================================================
// 4. SCOPE CONFLICT DETECTOR ("only/just X" vs "also want/need/add Y")
// ============================================================================

const CASUAL_ONLY_JUST_RE =
  /\b(?:only|just)\s+(?:wanted\s+to|want\s+to\s+(?:check|ask|confirm|say)|checking|asking|wondering|if\s+possible|available|in\s+case|a\s+(?:quick\s+question|heads\s*up|note|reminder)|on\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|for\s+(?:reference|example|now)|starting|around)\b/i;

const ONLY_JUST_SCOPE_RE =
  /\b(?:only|just)\s+(?:need|want|require|build|create|include|includes|looking\s+for|design|make|focus\s+on|start\s+with)?\s*(?:a|an|the|one|1)?\s*([^.,;\n!?]{2,65})/i;

const ALSO_ADD_SCOPE_RE =
  /\b(?:also|additionally)\s+(?:need|want|add|include|require|would\s+like|looking\s+for|build|create)(?:\s+to\s+(?:add|include|have|build))?\s+([^.,;\n!?]{2,65})/i;

const NON_SCOPE_TOPIC_RE =
  /^(?:my\s+)?(?:deadline|launch\s+date|due\s+date|budget|price|cost|question|call|meeting|email|reply|feedback)\b/i;

function normalizeScopeFragment(fragment: string): string {
  return fragment
    .toLowerCase()
    .replace(/\b(?:a|an|the|some|any|our|my)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectScopeConflicts(
  fullText: string,
  sentences: SentenceSpan[]
): Conflict[] {
  const onlyClaims: Array<{
    sentenceIndex: number;
    normPayload: string;
    quote: ConflictQuote;
  }> = [];

  const alsoClaims: Array<{
    sentenceIndex: number;
    normPayload: string;
    quote: ConflictQuote;
  }> = [];

  for (const sentence of sentences) {
    // Check "only/just X"
    if (!CASUAL_ONLY_JUST_RE.test(sentence.text)) {
      const mOnly = ONLY_JUST_SCOPE_RE.exec(sentence.text);
      if (mOnly) {
        const payload = mOnly[1].trim();
        // Require either an explicit scope verb before payload OR non-budget/date/meta payload
        const hasScopeVerb =
          /\b(?:only|just)\s+(?:need|want|require|build|create|include|includes|looking\s+for|design|make|focus\s+on|start\s+with)\b/i.test(
            mOnly[0]
          ) ||
          /\b(?:need|want|require|looking\s+for|build|create|scope)\b/i.test(
            sentence.text
          ) ||
          /^(?:only|just)\s+(?:a|an|the|one|1|\w+)/i.test(mOnly[0]);

        if (
          hasScopeVerb &&
          payload.length >= 2 &&
          !NON_SCOPE_TOPIC_RE.test(payload) &&
          !/^\d+$/.test(payload)
        ) {
          const quote = makeVerifiedQuote(
            fullText,
            sentence.start + mOnly.index,
            sentence.start + mOnly.index + mOnly[0].length
          );
          if (quote) {
            onlyClaims.push({
              sentenceIndex: sentence.index,
              normPayload: normalizeScopeFragment(payload),
              quote,
            });
          }
        }
      }
    }

    // Check "also want/need/add Y"
    const mAlso = ALSO_ADD_SCOPE_RE.exec(sentence.text);
    if (mAlso) {
      const payload = mAlso[1].trim();
      if (
        payload.length >= 2 &&
        !NON_SCOPE_TOPIC_RE.test(payload) &&
        !/\b(?:confirm|let\s+me\s+know|send\s+an\s+invoice)\b/i.test(payload)
      ) {
        const quote = makeVerifiedQuote(
          fullText,
          sentence.start + mAlso.index,
          sentence.start + mAlso.index + mAlso[0].length
        );
        if (quote) {
          alsoClaims.push({
            sentenceIndex: sentence.index,
            normPayload: normalizeScopeFragment(payload),
            quote,
          });
        }
      }
    }
  }

  for (const onlyItem of onlyClaims) {
    const matchAlso = alsoClaims.find(
      (alsoItem) =>
        alsoItem.sentenceIndex !== onlyItem.sentenceIndex &&
        alsoItem.normPayload.length >= 2 &&
        onlyItem.normPayload !== alsoItem.normPayload
    );
    if (!matchAlso) continue;

    const conflict = buildConflict(
      fullText,
      "conflict-scope-1",
      "scope",
      `Conflicting scope: "${onlyItem.quote.quote}" vs "${matchAlso.quote.quote}"`,
      onlyItem.quote,
      matchAlso.quote,
      `You noted both "${onlyItem.quote.quote}" and "${matchAlso.quote.quote}" — should the extra item be included or kept out of scope?`
    );
    if (conflict) return [conflict];
  }

  return [];
}

// ============================================================================
// PUBLIC PURE ENTRYPOINT
// ============================================================================

export function detectConflicts(text: string): Conflict[] {
  if (!text || typeof text !== "string" || text.trim().length < 3) {
    return [];
  }

  const sentences = splitSentencesWithOffsets(text);
  if (sentences.length < 2) {
    return [];
  }

  const raw: Conflict[] = [
    ...detectQuantityConflicts(text, sentences),
    ...detectDeadlineConflicts(text, sentences),
    ...detectBudgetConflicts(text, sentences),
    ...detectScopeConflicts(text, sentences),
  ];

  // Final strict substring guarantee: text.slice(start, end) === quote
  return raw.filter((c) => {
    const [q1, q2] = c.quotes;
    return (
      q1.start >= 0 &&
      q1.end > q1.start &&
      q1.end <= text.length &&
      text.slice(q1.start, q1.end) === q1.quote &&
      q2.start >= 0 &&
      q2.end > q2.start &&
      q2.end <= text.length &&
      text.slice(q2.start, q2.end) === q2.quote
    );
  });
}
