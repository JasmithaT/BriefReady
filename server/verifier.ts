import { type Item, ItemSchema } from "../shared/schema.ts";

export interface QuoteMatch {
  quote: string;
  start: number;
  end: number;
}

export type CandidateItem = Omit<Item, "start" | "end">;

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith("“") && trimmed.endsWith("”"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function hasMeaningfulContent(text: string): boolean {
  return /[\p{L}\p{N}$£€¥₹]/u.test(text) && text.trim().length >= 2;
}

function safeLowerChar(ch: string): string {
  const lower = ch.toLowerCase();
  return lower.length === 1 ? lower : ch;
}

function normalizeWhitespacePreservingOffsets(text: string): {
  norm: string;
  indexMap: number[];
} {
  const normalizedChars: string[] = [];
  const indexMap: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      if (!prevWasSpace && normalizedChars.length > 0) {
        normalizedChars.push(" ");
        indexMap.push(i);
        prevWasSpace = true;
      }
    } else {
      normalizedChars.push(safeLowerChar(ch));
      indexMap.push(i);
      prevWasSpace = false;
    }
  }

  return { norm: normalizedChars.join(""), indexMap };
}

/**
 * Verifies that a quote actually appears as a contiguous span inside sourceText.
 * Returns the exact substring from sourceText and its character offsets, or null.
 */
export function verifyQuoteAgainstText(
  sourceText: string,
  rawQuote?: string
): QuoteMatch | null {
  if (!rawQuote || typeof rawQuote !== "string") {
    return null;
  }

  const candidates = [rawQuote.trim(), stripOuterQuotes(rawQuote)];

  for (const candidate of candidates) {
    if (!hasMeaningfulContent(candidate)) {
      continue;
    }

    // 1. Exact substring match
    const exactIdx = sourceText.indexOf(candidate);
    if (exactIdx !== -1) {
      return {
        quote: sourceText.slice(exactIdx, exactIdx + candidate.length),
        start: exactIdx,
        end: exactIdx + candidate.length,
      };
    }

    // 2. Case-insensitive exact-length match, only when toLowerCase preserves string lengths
    const lowerSource = sourceText.toLowerCase();
    const lowerCandidate = candidate.toLowerCase();
    if (
      lowerSource.length === sourceText.length &&
      lowerCandidate.length === candidate.length
    ) {
      const ciIdx = lowerSource.indexOf(lowerCandidate);
      if (ciIdx !== -1) {
        return {
          quote: sourceText.slice(ciIdx, ciIdx + candidate.length),
          start: ciIdx,
          end: ciIdx + candidate.length,
        };
      }
    }

    // 3. Whitespace-normalized contiguous match mapped 1:1 back to original offsets
    const { norm: normSource, indexMap } =
      normalizeWhitespacePreservingOffsets(sourceText);
    const { norm: normCandidateRaw } = normalizeWhitespacePreservingOffsets(
      candidate.trim()
    );
    const normCandidate = normCandidateRaw.trim();
    if (normCandidate.length >= 2) {
      const normIdx = normSource.indexOf(normCandidate);
      if (normIdx !== -1) {
        const start = indexMap[normIdx];
        const lastNormIdx = normIdx + normCandidate.length - 1;
        const end = indexMap[lastNormIdx] + 1;
        const exactSlice = sourceText.slice(start, end);
        if (hasMeaningfulContent(exactSlice)) {
          return {
            quote: exactSlice,
            start,
            end,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Quote-Verification Guard:
 * Every confirmed or unclear item MUST include an exact quote verified against sourceText.
 * Missing items must never carry fabricated quotes or offsets.
 */
export function verifyAndFilterItems(
  sourceText: string,
  candidates: CandidateItem[]
): { items: Item[]; rejectedCount: number } {
  const verified: Item[] = [];
  let rejectedCount = 0;

  for (const candidate of candidates) {
    if (candidate.status === "confirmed" || candidate.status === "unclear") {
      const match = verifyQuoteAgainstText(sourceText, candidate.quote);
      if (!match) {
        rejectedCount += 1;
        continue;
      }

      const hydrated: Item = {
        ...candidate,
        quote: match.quote,
        start: match.start,
        end: match.end,
      };

      const parsed = ItemSchema.safeParse(hydrated);
      if (!parsed.success) {
        rejectedCount += 1;
        continue;
      }

      verified.push(parsed.data);
    } else {
      const sanitizedMissing: Item = {
        id: candidate.id,
        status: "missing",
        category: candidate.category,
        title: candidate.title,
        note: candidate.note,
        question: candidate.question,
        priority: candidate.priority ?? 2,
        source: candidate.source,
      };

      const parsed = ItemSchema.safeParse(sanitizedMissing);
      if (!parsed.success) {
        rejectedCount += 1;
        continue;
      }

      verified.push(parsed.data);
    }
  }

  return { items: verified, rejectedCount };
}
