import { detectQuestionIntent } from "../shared/questionDeduplicator.ts";
import type { Item } from "../shared/schema.ts";

const EXPLICIT_MONEY_RE =
  /(?:[$£€]\s?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s?[kK])?|\b\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s?[kK])?\s?(?:USD|EUR|GBP|CAD|AUD)\b)/i;

const TENTATIVE_HEDGE_RE =
  /\b(?:tentative(?:ly)?|aiming(?:\s+for)?|hoping(?:\s+to|\s+for)?|ideally|target(?:ing)?|roughly|approx(?:imately)?|around|maybe|possibly|probably|likely|sometime|est(?:imate|imated)?|if\s+possible)\b/i;

const FIRM_DATE_RE =
  /\b(?:(?:by|before|on|due(?:\s+on)?|launch(?:\s+on|\s+by)?|deadline(?:\s+is)?)\s+(?:(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))|(?:in|within)\s+\d+\s+(?:days?|weeks?|months?))\b/i;

const PLATFORM_NAMES = [
  "ios",
  "android",
  "web app",
  "react native",
  "flutter",
  "wordpress",
  "webflow",
  "shopify",
  "squarespace",
  "wix",
  "next.js",
  "nextjs",
  "react",
  "vercel",
  "netlify",
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasTextKeyword(text: string, kw: string): boolean {
  return new RegExp(`\\b${escapeRegex(kw)}\\b`, "i").test(text);
}

function isResponsibilityFollowUpItem(item: Pick<Item, "id" | "title">): boolean {
  return (
    item.id.startsWith("resp-followup-") ||
    /^Missing asset details:/i.test(item.title) ||
    /^Client-supplied asset details/i.test(item.title)
  );
}

export function isTentativeTimelineItem(
  item: Pick<Item, "status" | "category" | "title" | "question">
): boolean {
  if (item.category !== "date") return false;
  const hay = `${item.title} ${item.question ?? ""}`;
  return /\btentative\b|\block\s+(?:that|this)\s+in\b|\bconfirm\s+(?:that|this)\s+(?:as\s+(?:a|the)\s+)?target\b|\byou\s+mentioned\b/i.test(
    hay
  );
}

function hasConfirmedBudget(originalText: string, confirmedItems: Item[]): boolean {
  if (confirmedItems.some((i) => i.status === "confirmed" && i.category === "budget")) {
    return true;
  }
  return EXPLICIT_MONEY_RE.test(originalText);
}

function hasConfirmedFirmDate(originalText: string, confirmedItems: Item[]): boolean {
  if (confirmedItems.some((i) => i.status === "confirmed" && i.category === "date")) {
    return true;
  }
  const match = FIRM_DATE_RE.exec(originalText);
  if (!match) return false;
  const before = originalText.slice(Math.max(0, match.index - 40), match.index);
  return !TENTATIVE_HEDGE_RE.test(before);
}

function hasConfirmedPages(originalText: string, confirmedItems: Item[]): boolean {
  const lower = originalText.toLowerCase();
  if (/\b\d+[-\s]?pages?\b/i.test(lower)) return true;
  if (/\b(?:landing\s+page|one-?pager|single\s+page)\b/i.test(lower)) return true;
  const pageNamesMatched = [
    "home",
    "about",
    "services",
    "pricing",
    "contact",
    "blog",
    "portfolio",
    "faq",
  ].filter((name) => hasTextKeyword(lower, name));
  if (pageNamesMatched.length >= 2) return true;

  return confirmedItems.some(
    (i) =>
      i.status === "confirmed" &&
      (i.category === "scope" || i.category === "deliverable") &&
      /\b(?:\d+[-\s]?pages?|landing\s+page|one-?pager)\b/i.test(
        `${i.title} ${i.quote ?? ""}`
      )
  );
}

function hasConfirmedRevisions(originalText: string, confirmedItems: Item[]): boolean {
  if (/\b\d+\s+(?:rounds?\s+of\s+(?:edits?|revisions?)|revisions?)\b/i.test(originalText)) {
    return true;
  }
  return confirmedItems.some(
    (i) =>
      i.status === "confirmed" &&
      /\b\d+\s+(?:rounds?\s+of\s+(?:edits?|revisions?)|revisions?)\b/i.test(
        `${i.title} ${i.quote ?? ""}`
      )
  );
}

function detectConfirmedPlatforms(originalText: string): string[] {
  return PLATFORM_NAMES.filter((p) => hasTextKeyword(originalText, p));
}

function hasConfirmedOwnershipForAsset(
  assetRegex: RegExp,
  originalText: string,
  confirmedItems: Item[]
): boolean {
  const confirmedResp = confirmedItems.filter(
    (i) => i.status === "confirmed" && i.category === "responsibility"
  );
  if (
    confirmedResp.some((i) => assetRegex.test(`${i.title} ${i.quote ?? ""}`))
  ) {
    return true;
  }
  // Check sentences with explicit client/freelancer ownership verbs
  const sentences = originalText.split(/[.!?\n;]+/);
  const ownershipVerb =
    /\b(?:i|we|our\s+team|client|you|freelancer|designer|developer)\s+(?:will|'ll|can|already)?\s*(?:send|provide|supply|share|write|create|shoot|own|manage|handle)\b/i;
  return sentences.some((s) => ownershipVerb.test(s) && assetRegex.test(s));
}

/**
 * Cross-checks every generated clarification item against the original client
 * message and confirmed facts:
 * - Removes questions asking for already-confirmed info
 * - Preserves tentative timelines as confirmation questions (never treats as unknown)
 * - Tailors partial questions (e.g. copy vs photos, domain vs platform) so nothing
 *   already provided is re-asked
 */
export function crossCheckAndFilterQuestions(
  originalText: string,
  items: Item[]
): Item[] {
  const confirmedItems = items.filter((i) => i.status === "confirmed");
  const budgetConfirmed = hasConfirmedBudget(originalText, confirmedItems);
  const firmDateConfirmed = hasConfirmedFirmDate(originalText, confirmedItems);
  const tentativeTimelinePresent = items.some((i) =>
    isTentativeTimelineItem(i)
  );
  const pagesConfirmed = hasConfirmedPages(originalText, confirmedItems);
  const revisionsConfirmed = hasConfirmedRevisions(originalText, confirmedItems);
  const confirmedPlatforms = detectConfirmedPlatforms(originalText);

  const photosOwned = hasConfirmedOwnershipForAsset(
    /\b(?:photos?|photography|images?|visuals?)\b/i,
    originalText,
    confirmedItems
  );
  const copyOwned = hasConfirmedOwnershipForAsset(
    /\b(?:copy|copywriting|written\s+content|text)\b/i,
    originalText,
    confirmedItems
  );
  const logoOwned = hasConfirmedOwnershipForAsset(
    /\b(?:logo|brand(?:ing)?|brand\s+guidelines|brand\s+assets)\b/i,
    originalText,
    confirmedItems
  );
  const footageOwned = hasConfirmedOwnershipForAsset(
    /\b(?:footage|raw\s+footage|video\s+clips)\b/i,
    originalText,
    confirmedItems
  );
  const scriptOwned = hasConfirmedOwnershipForAsset(
    /\b(?:script)\b/i,
    originalText,
    confirmedItems
  );
  const domainOwned = hasConfirmedOwnershipForAsset(
    /\bdomain\b/i,
    originalText,
    confirmedItems
  );
  const hostingOwned = hasConfirmedOwnershipForAsset(
    /\bhosting\b/i,
    originalText,
    confirmedItems
  );

  const wordCountConfirmed =
    /\b\d[\d,]*\s*(?:-|\s)?words?\b/i.test(originalText);
  const contentQtyConfirmed =
    /\b\d+\s+(?:articles?|blog\s+posts?|posts?|emails?|pieces?|descriptions?)\b/i.test(
      originalText
    );
  const videoLengthConfirmed =
    /\b\d+\s*(?:s|sec|seconds?|m|min|minutes?)\b/i.test(originalText);
  const aspectRatioConfirmed =
    /\b(?:16:9|9:16|1:1|4:5|1080p|4k)\b/i.test(originalText);

  const hasOpenEndedScopeTerm =
    /\b(?:etc|and\s+so\s+on|a\s+few|several|some|many|simple|basic|standard)\b/i.test(
      originalText
    );
  const confirmedFeatures = confirmedItems.filter(
    (i) => i.category === "feature"
  );

  const filtered: Item[] = [];

  for (const item of items) {
    if (item.status === "confirmed") {
      filtered.push(item);
      continue;
    }

    const question = (item.question ?? "").trim();
    if (!question) {
      filtered.push(item);
      continue;
    }

    // Responsibility missing-detail follow-up items are already tailored to missing
    // format/quantity/delivery date and must always be preserved
    if (isResponsibilityFollowUpItem(item)) {
      filtered.push(item);
      continue;
    }

    const intent = detectQuestionIntent(item);
    const qLower = question.toLowerCase();
    const hayLower = `${item.title} ${question}`.toLowerCase();

    // 1. Never ask about budget if budget is already explicitly confirmed
    if (
      budgetConfirmed &&
      (intent === "budget" ||
        item.category === "budget" ||
        /\b(?:budget|price\s+range|rate\s+expectation|how\s+much\s+(?:are\s+you\s+spending|do\s+you\s+plan))\b/i.test(
          qLower
        ))
    ) {
      continue;
    }

    // 2. Never ask generic target/launch date questions when a firm date is confirmed
    if (
      firmDateConfirmed &&
      (intent === "timeline" ||
        (item.category === "date" &&
          !/\bperformance|page-load|loading\b/i.test(qLower)))
    ) {
      continue;
    }

    // 3. Preserve tentative timelines — remove generic "what is your target date?"
    //    questions that treat the timeline as completely unknown
    if (
      tentativeTimelinePresent &&
      !isTentativeTimelineItem(item) &&
      (intent === "timeline" || item.category === "date")
    ) {
      continue;
    }

    // 4. Never ask page list/count if pages were explicitly provided
    if (
      pagesConfirmed &&
      /\b(?:which\s+(?:exact\s+)?pages|how\s+many\s+(?:exact\s+)?pages|page\s+count|exact\s+page\s+list)\b/i.test(
        hayLower
      )
    ) {
      continue;
    }

    // 5. Never ask revision count if revisions were explicitly stated
    if (
      revisionsConfirmed &&
      (intent === "revisions" ||
        /\b(?:how\s+many\s+revisions?|rounds?\s+of\s+(?:edits?|revisions?))\b/i.test(
          hayLower
        ))
    ) {
      continue;
    }

    // 6. Never ask target platforms (iOS/Android/Web or CMS preference) when already stated
    if (
      confirmedPlatforms.length > 0 &&
      /\b(?:which\s+platforms?\s+(?:must|do\s+you|should)|ios,\s*android|platform\s+preference)\b/i.test(
        qLower
      )
    ) {
      // If it's the combined domain+hosting+platform question and domain/hosting are still unknown,
      // remove only the already-answered platform part
      if (/\bdomain\b/i.test(qLower) && /\bhosting\b/i.test(qLower)) {
        if (domainOwned && hostingOwned) {
          continue;
        }
        filtered.push({
          ...item,
          question:
            "Do you already own a domain and hosting account, or should setup be included?",
        });
        continue;
      }
      continue;
    }

    // 7. Never ask domain/hosting ownership when both are already explicitly settled
    if (
      domainOwned &&
      hostingOwned &&
      (intent === "domain_hosting" ||
        /\b(?:domain\s+and\s+hosting|own\s+a\s+domain)\b/i.test(qLower))
    ) {
      continue;
    }

    // 8. Never ask who provides photos/copy/logo/footage if ownership is already confirmed
    if (
      (item.category === "responsibility" || intent === "content_provider") &&
      !isResponsibilityFollowUpItem(item)
    ) {
      const asksAboutPhotos = /\b(?:photos?|images?)\b/i.test(qLower);
      const asksAboutCopy = /\b(?:copy|text|copywriting)\b/i.test(qLower);
      const asksAboutLogo = /\b(?:logo|brand\s+guidelines|brand\s+assets)\b/i.test(
        qLower
      );
      const asksAboutFootage = /\b(?:raw\s+footage|footage)\b/i.test(qLower);
      const asksAboutScript = /\bscript\b/i.test(qLower);

      if (asksAboutPhotos && asksAboutCopy) {
        if (photosOwned && copyOwned) {
          continue;
        }
        if (photosOwned && !copyOwned) {
          filtered.push({
            ...item,
            title: "Written copy provider",
            question:
              "Will you provide the final written copy, or should copywriting be included?",
          });
          continue;
        }
        if (copyOwned && !photosOwned) {
          filtered.push({
            ...item,
            title: "Photography & imagery provider",
            question:
              "Will you provide the photos and images, or should stock/custom sourcing be included?",
          });
          continue;
        }
      }

      if (asksAboutFootage && asksAboutScript) {
        if (footageOwned && scriptOwned) {
          continue;
        }
        if (footageOwned && !scriptOwned) {
          filtered.push({
            ...item,
            title: "Script provider",
            question:
              "Will you supply the script, or should scriptwriting be included?",
          });
          continue;
        }
        if (scriptOwned && !footageOwned) {
          filtered.push({
            ...item,
            title: "Raw footage provider",
            question:
              "Will you supply the raw footage, or should stock footage/filming be included?",
          });
          continue;
        }
      }

      if (
        (asksAboutPhotos && !asksAboutCopy && photosOwned) ||
        (asksAboutCopy && !asksAboutPhotos && copyOwned) ||
        (asksAboutLogo && logoOwned) ||
        (asksAboutFootage && !asksAboutScript && footageOwned) ||
        (asksAboutScript && !asksAboutFootage && scriptOwned)
      ) {
        continue;
      }
    }

    // Also skip style_references "Do you have existing brand guidelines/logo files?" when logo/brand is confirmed,
    // keeping only the visual reference sites part
    if (
      logoOwned &&
      /\bexisting\s+brand\s+guidelines\/logo\s+files\b/i.test(qLower)
    ) {
      filtered.push({
        ...item,
        question: "Could you share 2–3 reference websites you like for visual direction?",
      });
      continue;
    }

    // 9. Content word count & quantity, video length & aspect ratio checks
    if (
      wordCountConfirmed &&
      /\b(?:word\s+count|target\s+word|length\s+do\s+you\s+expect)\b/i.test(
        qLower
      )
    ) {
      continue;
    }
    if (
      contentQtyConfirmed &&
      /\b(?:how\s+many\s+(?:exact\s+)?pieces|exact\s+piece\s+count)\b/i.test(
        hayLower
      )
    ) {
      continue;
    }
    if (
      videoLengthConfirmed &&
      /\b(?:target\s+runtime|video\s+duration|how\s+long\s+(?:should|will)\s+the\s+video)\b/i.test(
        hayLower
      )
    ) {
      continue;
    }
    if (
      aspectRatioConfirmed &&
      /\b(?:aspect\s+ratios?|resolutions?|16:9|9:16)\b/i.test(qLower)
    ) {
      // If platform wasn't stated, keep only publishing platform question; otherwise remove
      const platformStated = /\b(?:youtube|tiktok|reels|instagram|linkedin)\b/i.test(
        originalText
      );
      if (platformStated) {
        continue;
      }
      if (/\bwhere\s+will\s+the\s+video\s+be\s+published\b/i.test(qLower)) {
        filtered.push({
          ...item,
          question: "Which platforms will the video be published on?",
        });
        continue;
      }
      continue;
    }

    // 10. Never ask generic "which features do you need?" when features are explicitly confirmed
    //     and no open-ended catchall ("etc", "a few", "simple") exists
    if (
      confirmedFeatures.length > 0 &&
      !hasOpenEndedScopeTerm &&
      item.source === "ai" &&
      item.category === "feature" &&
      /\b(?:which|what)\s+(?:specific\s+)?features\b/i.test(qLower)
    ) {
      continue;
    }

    filtered.push(item);
  }

  return filtered;
}
