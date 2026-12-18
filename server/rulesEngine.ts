import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  detectLanguage,
  normalizeIndicDigits,
  WB_END,
  WB_START,
} from "../shared/language.ts";
import type {
  Item,
  ItemCategory,
  ItemSource,
  Priority,
  ProjectType,
} from "../shared/schema.ts";
import type { CandidateItem } from "./verifier.ts";

interface VagueTermRule {
  term: string;
  category: ItemCategory;
  title: string;
  note: string;
  question: string;
  priority: Priority;
  requireLanguage?: "hi" | "ta";
}

interface ChecklistRule {
  key: string;
  category: ItemCategory;
  title: string;
  note: string;
  question: string;
  priority: Priority;
  settledByCategories: ItemCategory[];
  settledKeywords: string[];
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rulesDir =
  [
    path.join(currentDir, "rules"),
    path.resolve(process.cwd(), "server", "rules"),
    path.resolve(currentDir, "..", "server", "rules"),
  ].find((dir) => fs.existsSync(path.join(dir, "vague-terms.json"))) ??
  path.join(currentDir, "rules");

const vagueTerms: VagueTermRule[] = JSON.parse(
  fs.readFileSync(path.join(rulesDir, "vague-terms.json"), "utf8")
);

const checklistsByType: Record<ProjectType, ChecklistRule[]> = {
  website: JSON.parse(
    fs.readFileSync(path.join(rulesDir, "checklists/website.json"), "utf8")
  ),
  app: JSON.parse(
    fs.readFileSync(path.join(rulesDir, "checklists/app.json"), "utf8")
  ),
  design: JSON.parse(
    fs.readFileSync(path.join(rulesDir, "checklists/design.json"), "utf8")
  ),
  content: JSON.parse(
    fs.readFileSync(path.join(rulesDir, "checklists/content.json"), "utf8")
  ),
  video: JSON.parse(
    fs.readFileSync(path.join(rulesDir, "checklists/video.json"), "utf8")
  ),
  other: JSON.parse(
    fs.readFileSync(path.join(rulesDir, "checklists/other.json"), "utf8")
  ),
};

const PROJECT_TYPE_KEYWORDS: Record<Exclude<ProjectType, "other">, string[]> = {
  website: [
    "website",
    "web site",
    "landing page",
    "homepage",
    "home page",
    "wordpress",
    "webflow",
    "shopify",
    "squarespace",
    "wix",
    "ecommerce",
    "e-commerce",
    "online store",
    "domain",
    "hosting",
    "contact form",
    "pages",
    "sitemap",
    "portfolio site",
    "வெப்சைட்",
    "இணையதளம்",
    "வலைத்தளம்",
    "वेबसाइट",
  ],
  app: [
    "mobile app",
    "web app",
    "ios",
    "android",
    "app store",
    "play store",
    "saas",
    "dashboard",
    "authentication",
    "user login",
    "user accounts",
    "database",
    "api",
    "react native",
    "flutter",
    "push notifications",
    "onboarding",
    "app",
    "மொபைல் ஆப்",
    "ஆப்",
    "मोबाइल ऐप",
    "ऐप",
  ],
  design: [
    "logo",
    "brand identity",
    "branding",
    "brand guidelines",
    "flyer",
    "brochure",
    "poster",
    "packaging",
    "figma",
    "mockup",
    "ui/ux",
    "social media graphics",
    "business card",
    "illustration",
    "pitch deck",
    "banner",
    "லோகோ",
    "போஸ்டர்",
    "பேனர்",
    "लोगो",
    "पोस्टर",
    "बैनर",
    "डिज़ाइन",
  ],
  content: [
    "blog post",
    "blog posts",
    "article",
    "articles",
    "copywriting",
    "copy",
    "newsletter",
    "email sequence",
    "product descriptions",
    "whitepaper",
    "case study",
    "ghostwriting",
    "words",
    "seo copy",
    "script",
    "கட்டுரை",
    "வலைப்பதிவு",
    "ब्लॉग",
    "लेख",
    "कंटेंट",
  ],
  video: [
    "video",
    "promo video",
    "explainer video",
    "youtube",
    "tiktok",
    "reels",
    "footage",
    "voiceover",
    "voice-over",
    "motion graphics",
    "animation",
    "editing",
    "edit",
    "1080p",
    "4k",
    "16:9",
    "9:16",
    "b-roll",
    "வீடியோ",
    "ரீல்ஸ்",
    "वीडियो",
    "रील्स",
  ],
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function makeId(prefix: string, index: number): string {
  return `${prefix}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Returns the clause substring immediately preceding a match index
 * (back to the nearest sentence or clause separator).
 */
function getPrecedingClause(text: string, matchStart: number): string {
  const windowStart = Math.max(0, matchStart - 85);
  const slice = text.slice(windowStart, matchStart);
  const sepIdx = Math.max(
    slice.lastIndexOf("."),
    slice.lastIndexOf("!"),
    slice.lastIndexOf("?"),
    slice.lastIndexOf(";"),
    slice.lastIndexOf("\n")
  );
  return (sepIdx >= 0 ? slice.slice(sepIdx + 1) : slice).toLowerCase();
}

function getSurroundingSentence(text: string, matchStart: number, matchEnd: number): string {
  const before = text.slice(0, matchStart);
  const after = text.slice(matchEnd);
  const startIdx = Math.max(
    before.lastIndexOf(".") + 1,
    before.lastIndexOf("!") + 1,
    before.lastIndexOf("?") + 1,
    before.lastIndexOf("\n") + 1,
    0
  );
  const endOffset = after.search(/[.!?\n]/);
  const endIdx = endOffset === -1 ? text.length : matchEnd + endOffset;
  return text.slice(startIdx, endIdx).toLowerCase();
}

const EXISTING_CONTEXT_CUES =
  /\b(?:already\s+(?:have|has|use|using|built|created|run|running|own)|currently\s+(?:have|has|use|using|run|running|on|built)|our\s+(?:existing|current|old)|my\s+(?:existing|current|old)|existing|current\s+(?:site|website|app|system|crm|store|platform|logo|brand)|integrat(?:e|es|ing)\s+with(?:\s+our|\s+the)?|connect(?:s|ed|ing)?\s+to(?:\s+our|\s+the)?|sync(?:s|ed|ing)?\s+with(?:\s+our|\s+the)?|migrat(?:e|ing)\s+from)\b/i;

const REFERENCE_CONTEXT_CUES =
  /\b(?:like\s+(?:our|their|the|a)|similar\s+to|inspired\s+by|such\s+as|for\s+example|competitor'?s?|example\s+of)\b/i;

const NEGATION_CUES =
  /\b(?:no|not|without|don't\s+need|do\s+not\s+need|don't\s+want|do\s+not\s+want|skip|excluding|except)\s*$/i;

const POSITIVE_REQUEST_CUES =
  /\b(?:need|want|looking\s+for|build|create|design|develop|make|produce|edit|write|redesign|revamp|rebuild|launch|require|scope\s+includes)\b/i;

const REDESIGN_CUES = /\b(?:redesign|revamp|rebuild|refresh|overhaul|replace|migrate)\b/i;

export type MentionRole =
  | "requested"
  | "existing-context"
  | "reference"
  | "negated";

export function classifyMentionContext(
  text: string,
  matchStart: number,
  matchEnd: number
): MentionRole {
  const preceding = getPrecedingClause(text, matchStart);
  const sentence = getSurroundingSentence(text, matchStart, matchEnd);

  // Check immediate negation (e.g. "without a blog", "no mobile app")
  if (NEGATION_CUES.test(preceding.trim())) {
    return "negated";
  }

  // Check reference/comparison mentions ("like Stripe's website", "similar to ...")
  if (REFERENCE_CONTEXT_CUES.test(preceding)) {
    return "reference";
  }

  // Check existing system/asset/integration mentions
  // Exception: if the clause explicitly says "redesign/rebuild our existing website", it IS requested!
  if (EXISTING_CONTEXT_CUES.test(preceding)) {
    if (REDESIGN_CUES.test(preceding)) {
      return "requested";
    }
    return "existing-context";
  }

  // Also check if sentence says "we have X and need Y" where X appears before "need/want"
  const relClause = sentence;
  const requestMatch = POSITIVE_REQUEST_CUES.exec(relClause);
  const existingMatch = EXISTING_CONTEXT_CUES.exec(relClause);
  if (existingMatch && !REDESIGN_CUES.test(preceding)) {
    // If existing cue is closer/before the match and no positive request cue comes right before match
    const matchTextLower = text.slice(matchStart, matchEnd).toLowerCase();
    const matchPosInSentence = relClause.indexOf(matchTextLower);
    if (
      matchPosInSentence !== -1 &&
      existingMatch.index < matchPosInSentence &&
      (!requestMatch || requestMatch.index > matchPosInSentence)
    ) {
      return "existing-context";
    }
  }

  return "requested";
}

export function detectProjectType(text: string): ProjectType {
  const scores: Record<Exclude<ProjectType, "other">, number> = {
    website: 0,
    app: 0,
    design: 0,
    content: 0,
    video: 0,
  };

  for (const [type, keywords] of Object.entries(PROJECT_TYPE_KEYWORDS) as Array<
    [Exclude<ProjectType, "other">, string[]]
  >) {
    for (const kw of keywords) {
      const pattern = new RegExp(
        `${WB_START}${escapeRegex(kw)}${WB_END}`,
        "giu"
      );
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const role = classifyMentionContext(
          text,
          match.index,
          match.index + match[0].length
        );
        if (role === "negated" || role === "reference") {
          continue;
        }
        const baseWeight = kw.includes(" ") ? 3 : kw === "app" ? 1 : 2;
        // Contextual mentions ("we have an existing WordPress website, want a mobile app")
        // carry much less weight than actively requested deliverables
        const roleMultiplier = role === "existing-context" ? 0.25 : 1;
        scores[type] += baseWeight * roleMultiplier;
      }
    }
  }

  let bestType: ProjectType = "other";
  let bestScore = 0;

  for (const [type, score] of Object.entries(scores) as Array<
    [Exclude<ProjectType, "other">, number]
  >) {
    if (score > bestScore) {
      bestScore = score;
      bestType = type;
    }
  }

  return bestScore > 0 ? bestType : "other";
}

const QTY_NUMBER_WORDS = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
] as const;

const QTY_NUM_SOURCE = `(?:\\d+|(?:${QTY_NUMBER_WORDS.join("|")}))`;

const COUNTED_NOUN_SOURCE =
  "(?:pages?|screens?|logos?(?:\\s+options?)?|blog\\s+posts?|posts?|articles?|emails?|videos?|reels?|design\\s+concepts?|concepts?|revisions?|rounds?\\s+of\\s+(?:edits|revisions)|பக்க(?:ம்|ங்கள்)?|பக்க|திரை(?:கள்)?|லோகோ(?:க்கள்)?|லோகோ|பதிவு(?:கள்)?|வீடியோ(?:க்கள்)?|வீடியோ|திருத்த(?:ம்|ங்கள்)|पेज(?:ों)?|पन्नों|पन्ने|पन्ना|स्क्रीन|लोगो|पोस्ट|वीडियो|रिवीज़न|रिवीजन)";

const RANGE_OR_BOUND_QUANTITY_REGEX = new RegExp(
  [
    `(?:(?:around|about|approx(?:imately)?\\.?|roughly|maybe|சுமார்|लगभग|करीब)\\s+)?(?:between|இடையே)\\s+${QTY_NUM_SOURCE}\\s+(?:and|மற்றும்)\\s+${QTY_NUM_SOURCE}(?:\\s+|-)${COUNTED_NOUN_SOURCE}`,
    `(?:(?:around|about|approx(?:imately)?\\.?|roughly|maybe|சுமார்|लगभग|करीब)\\s+)?${QTY_NUM_SOURCE}(?:\\s*[-–—]\\s*|\\s+(?:to|or|முதல்|அல்லது|से|या)\\s+)${QTY_NUM_SOURCE}(?:\\s+|-)${COUNTED_NOUN_SOURCE}`,
    `(?:up\\s+to|at\\s+most|at\\s+least|minimum(?:\\s+of)?|maximum(?:\\s+of)?|min\\.?|max\\.?|around|about|approx(?:imately)?\\.?|roughly|maybe|nearly|almost|சுமார்|குறைந்தது|அதிகபட்சம்|लगभग|करीब|कम\\s+से\\s+कम|ज़्यादा\\s+से\\s+ज़्यादा|ज्यादा\\s+से\\s+ज्यादा)\\s+${QTY_NUM_SOURCE}(?:\\+)?(?:\\s+|-)${COUNTED_NOUN_SOURCE}`,
    `(?:\\d+\\s*\\+|${QTY_NUM_SOURCE}\\s+(?:or\\s+(?:more|fewer|less)|அல்லது\\s+அதிகம்|या\\s+(?:अधिक|ज़्यादा|ज्यादा|कम)))(?:\\s+|-)${COUNTED_NOUN_SOURCE}`,
  ]
    .map((branch) => `${WB_START}${branch}${WB_END}`)
    .join("|"),
  "giu"
);

export function findQuantityRangeOrBoundMatches(
  text: string
): Array<{ start: number; end: number; quote: string }> {
  const normalized = normalizeIndicDigits(text);
  const regex = new RegExp(
    RANGE_OR_BOUND_QUANTITY_REGEX.source,
    RANGE_OR_BOUND_QUANTITY_REGEX.flags
  );
  const matches: Array<{ start: number; end: number; quote: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(normalized)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (start > 0 && /[$£€₹.]/.test(text[start - 1])) {
      continue;
    }
    matches.push({ start, end, quote: text.slice(start, end) });
  }
  return matches;
}

export function extractUnclearFromRules(
  text: string,
  source: ItemSource = "rules"
): CandidateItem[] {
  const normalizedText = normalizeIndicDigits(text);
  const sortedRules = [...vagueTerms].sort(
    (a, b) => b.term.length - a.term.length
  );

  const occupiedRanges: Array<{ start: number; end: number }> = [];
  const results: CandidateItem[] = [];
  let counter = 1;

  // 1. Tentative timelines (must be preserved and asked for confirmation, not treated as unknown)
  const tentativeTimelineRegex = new RegExp(
    `${WB_START}(?:(?:tentative(?:ly)?|aiming(?:\\s+for)?|hoping(?:\\s+to\\s+launch|\\s+to\\s+finish|\\s+for|\\s+to)?|ideally(?:\\s+by|\\s+around)?|target(?:ing)?(?:\\s+for|\\s+around)?|roughly|approx(?:imately)?|around|maybe(?:\\s+around|\\s+by)?|possibly(?:\\s+by)?|probably(?:\\s+by)?|sometime\\s+(?:in|around))\\s+(?:(?:late|early|mid)[-\\s]+)?(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\\s+\\d{1,2}(?:st|nd|rd|th)?)?(?:,?\\s+\\d{4})?|Q[1-4](?:\\s+\\d{4})?|next\\s+(?:week|month|quarter)|\\d{1,2}\\s*[-–to]+\\s*\\d{1,2}\\s+(?:days?|weeks?|months?)|\\d+\\s+(?:days?|weeks?|months?)|(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+|next\\s+)?(?:week|month)|(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))|(?:late|early|mid)[-\\s]+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\\s+\\d{4})?)${WB_END}`,
    "giu"
  );

  let tentMatch: RegExpExecArray | null;
  while ((tentMatch = tentativeTimelineRegex.exec(normalizedText)) !== null) {
    const start = tentMatch.index;
    const end = start + tentMatch[0].length;
    const quote = text.slice(start, end).trim();
    if (quote.length < 4) continue;
    const overlaps = occupiedRanges.some(
      (r) => !(end <= r.start || start >= r.end)
    );
    if (overlaps) continue;

    occupiedRanges.push({ start, end });
    results.push({
      id: makeId("unclear-tentative-date", counter++),
      status: "unclear",
      category: "date",
      title: `Tentative timeline: "${quote}"`,
      quote,
      note: `Client gave a tentative timeframe ("${quote}") rather than a confirmed deadline.`,
      question: `You mentioned "${quote}"—can we confirm that as the target timeline, or is there a firmer deadline?`,
      priority: 1,
      source,
    });
  }

  // 2. Quantities stated as a range, bound, or estimate (never mark one end as confirmed)
  for (const qtyMatch of findQuantityRangeOrBoundMatches(text)) {
    const { start, end, quote } = qtyMatch;
    const overlaps = occupiedRanges.some(
      (r) => !(end <= r.start || start >= r.end)
    );
    if (overlaps) continue;

    occupiedRanges.push({ start, end });
    results.push({
      id: makeId("unclear-quantity-range", counter++),
      status: "unclear",
      category: "scope",
      title: `Quantity given as a range or estimate: ${quote}`,
      quote,
      note: "Client gave a range or estimate, not an exact number.",
      question: `You mentioned ${quote}. Which exact number should I plan and quote for?`,
      priority: 1,
      source,
    });
  }

  const detectedLanguage = detectLanguage(text);

  for (const rule of sortedRules) {
    if (
      rule.requireLanguage &&
      detectedLanguage !== rule.requireLanguage &&
      detectedLanguage !== "mixed"
    ) {
      continue;
    }
    const pattern = new RegExp(
      `${WB_START}${escapeRegex(rule.term)}${WB_END}`,
      "giu"
    );
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = occupiedRanges.some(
        (r) => !(end <= r.start || start >= r.end)
      );
      if (overlaps) {
        continue;
      }

      occupiedRanges.push({ start, end });
      results.push({
        id: makeId("unclear-rule", counter++),
        status: "unclear",
        category: rule.category,
        title: rule.title,
        quote: text.slice(start, end),
        note: rule.note,
        question: rule.question,
        priority: rule.priority,
        source,
      });
      // Flag once per distinct vague term per message to avoid clutter
      break;
    }
  }

  // Flag unclear deliverable/asset ownership when client mentions assets/content/systems
  // without stating who provides or builds them
  const ownershipTargets: Array<{
    regex: RegExp;
    label: string;
    question: string;
  }> = [
    {
      regex: /\b(?:photos|photography|images|visuals|stock\s+photos)\b/i,
      label: "photos/imagery",
      question:
        "Who will supply the photos and images—will you provide them, or should stock/custom sourcing be included?",
    },
    {
      regex: /\b(?:copy|copywriting|written\s+content|site\s+text|website\s+text)\b/i,
      label: "written copy",
      question:
        "Who is responsible for the written copy—will your team provide final text, or should copywriting be included?",
    },
    {
      regex: /\b(?:raw\s+footage|footage|video\s+clips)\b/i,
      label: "video footage",
      question:
        "Who will supply the raw video footage—will you send recordings, or do we need stock/filming?",
    },
    {
      regex: /\b(?:script|voiceover|voice-over)\b/i,
      label: "script/voiceover",
      question:
        "Will you provide the script and voiceover, or should scriptwriting and voice talent be included?",
    },
    {
      regex: /\b(?:brand\s+assets|branding|logo)\b/i,
      label: "brand assets/logo",
      question:
        "Do you already own final logo and brand files to supply, or is brand design part of this deliverable?",
    },
    {
      regex: /\b(?:domain|hosting)\b/i,
      label: "domain & hosting",
      question:
        "Will you manage and pay for the domain and hosting directly, or should setup/migration be included?",
    },
  ];

  const explicitClientOwnershipRegex =
    /\b(?:I|we|our\s+team|client)\s+(?:will|'ll|can|already)?\s*(?:send|provide|supply|share|write|have|own|manage|handle)\b/i;
  const explicitFreelancerOwnershipRegex =
    /\b(?:you|freelancer|designer|developer)\s+(?:will|'ll|need\s+to|should)\s+(?:write|create|source|shoot|handle|provide|setup|set\s+up)\b/i;

  for (const target of ownershipTargets) {
    const match = target.regex.exec(text);
    if (!match) continue;

    const start = match.index;
    const end = start + match[0].length;
    const sentence = getSurroundingSentence(text, start, end);
    const role = classifyMentionContext(text, start, end);

    const hasExplicitOwnership =
      explicitClientOwnershipRegex.test(sentence) ||
      explicitFreelancerOwnershipRegex.test(sentence) ||
      role === "negated" ||
      role === "reference";

    // Only flag ownership if the request mentions the asset/deliverable without clarifying ownership
    // and isn't already flagged as an unclear span
    if (!hasExplicitOwnership && role !== "existing-context") {
      const overlaps = occupiedRanges.some(
        (r) => !(end <= r.start || start >= r.end)
      );
      if (!overlaps) {
        occupiedRanges.push({ start, end });
        results.push({
          id: makeId("unclear-ownership", counter++),
          status: "unclear",
          category: "responsibility",
          title: `Unclear deliverable ownership: ${target.label}`,
          quote: text.slice(start, end),
          note: `Mentioned "${text.slice(start, end)}" without stating whether the client supplies it or the freelancer creates/manages it.`,
          question: target.question,
          priority: 1,
          source,
        });
      }
    }
  }

  return results;
}

interface PatternSpec {
  regex: RegExp;
  category: ItemCategory;
  buildTitle: (matchText: string, role: MentionRole) => string;
  useContextClassifier?: boolean;
  isQuantityRule?: boolean;
  note?: string;
}

const CONFIRMED_PATTERNS: PatternSpec[] = [
  // Concrete Budgets & Money
  {
    regex: new RegExp(
      `(?:budget(?:\\s+is|\\s+of)?\\s*)?(?:(?:[$£€₹]|Rs\\.?|ரூ\\.?)\\s?\\d{1,3}(?:,\\d{2,3})*(?:\\.\\d{1,2})?(?:\\s?[kK])?(?:\\s*[-–to]+\\s*(?:[$£€₹]|Rs\\.?|ரூ\\.?)?\\s?\\d{1,3}(?:,\\d{2,3})*(?:\\.\\d{1,2})?(?:\\s?[kK])?)?|${WB_START}\\d{1,3}(?:,\\d{2,3})*(?:\\.\\d{1,2})?(?:\\s?[kK])?\\s?(?:USD|EUR|GBP|CAD|AUD|INR|Rs\\.?|rupees?|रुपये|ரூபாய்|ரூ)${WB_END})`,
      "giu"
    ),
    category: "budget",
    buildTitle: (m) => `Stated budget: ${m.trim()}`,
  },
  // Concrete Dates & Numeric Turnaround
  {
    regex:
      /\b(?:by|before|on|due(?:\s+on)?|launch(?:\s+on|\s+by)?|deadline(?:\s+is)?)\s+(?:(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|Q[1-4](?:\s+\d{4})?)\b/gi,
    category: "date",
    buildTitle: (m) => `Target date: ${m.trim()}`,
  },
  {
    regex: new RegExp(
      `(?:${WB_START}(?:in|within)\\s+\\d+\\s+(?:days?|weeks?|months?)${WB_END}|${WB_START}\\d+\\s+(?:நாள்|நாட்கள்|வாரம்|வாரங்கள்|மாதம்|மாதங்கள்)(?:\\s*(?:உள்|முன்))?${WB_END}|${WB_START}\\d+\\s+(?:दिन|दिनों|सप्ताह|हफ्ते|महीने)\\s*(?:में|तक|के\\s+अंदर)${WB_END})`,
      "giu"
    ),
    category: "date",
    buildTitle: (m) => `Requested timeframe: ${m.trim()}`,
  },
  // Explicit Deliverables & Quantities
  {
    regex: new RegExp(
      `${WB_START}(?:\\d+-page|${QTY_NUM_SOURCE}\\s+${COUNTED_NOUN_SOURCE})${WB_END}`,
      "giu"
    ),
    category: "scope",
    isQuantityRule: true,
    buildTitle: (m) => `Explicit quantity: ${m.trim()}`,
  },
  {
    regex: new RegExp(
      `${WB_START}(?:website|web\\s+site|வெப்சைட்|இணையதளம்|வலைத்தளம்|वेबसाइट)${WB_END}|${WB_START}(?:(?:a|an|the|new)\\s+)?(?:(?<!\\d[-–—])\\d+-page\\s+)?(?:landing\\s+page|homepage|mobile\\s+app|iOS\\s+app|Android\\s+app|web\\s+app|e-?commerce\\s+store|Shopify\\s+store|WordPress\\s+site|Webflow\\s+site|logo|brand\\s+guidelines|brand\\s+identity|pitch\\s+deck|promo\\s+video|explainer\\s+video|YouTube\\s+video|flyer|brochure|மொபைல்\\s+ஆப்|லோகோ|வீடியோ|मोबाइल\\s+ऐप|लोगो|वीडियो)${WB_END}`,
      "giu"
    ),
    category: "deliverable",
    useContextClassifier: true,
    buildTitle: (m, role) =>
      role === "existing-context"
        ? `Existing context: ${m.trim()}`
        : `Requested deliverable: ${m.trim()}`,
  },
  // Existing Systems, Assets & Integrations
  {
    regex:
      /\b(?:currently\s+(?:have|has|use|using|run|running|on)|already\s+(?:have|has|use|using|built|own)|our\s+(?:existing|current|old)|integrat(?:e|es|ing)\s+with(?:\s+our|\s+the)?|connect(?:s|ed|ing)?\s+to(?:\s+our|\s+the)?|sync(?:s|ed|ing)?\s+with(?:\s+our|\s+the)?)\s+[^.,;\n]{2,55}/gi,
    category: "constraint",
    buildTitle: (m) => `Existing context: ${m.trim()}`,
  },
  // Explicit Features
  {
    regex:
      /\b(?:contact\s+form|booking\s+system|online\s+booking|appointment\s+booking|payments?|Stripe|PayPal|checkout|shopping\s+cart|login|user\s+accounts?|authentication|admin\s+panel|dashboard|search\s+bar|newsletter\s+signup|CMS|blog|multi-?language|dark\s+mode|push\s+notifications|live\s+chat|voiceover|subtitles|captions)\b/gi,
    category: "feature",
    useContextClassifier: true,
    buildTitle: (m, role) =>
      role === "existing-context"
        ? `Existing context: ${m.trim()}`
        : `Requested feature: ${m.trim()}`,
  },
  // Responsibilities (Client or Freelancer providing materials)
  {
    regex:
      /\b(?:I|we|client|our\s+team)\s+(?:will|'ll|can|already)?\s*(?:send|provide|supply|share|write|have)\s+(?:(?:the|all|our|final)\s+)*(?:(?:\d[\d,]*\s+)?(?:[a-z0-9-]+\s+){0,3})?(?:photos?|images?|copy|text|content|logo|branding|brand\s+guidelines|footage|raw\s+footage|script|assets|domain|hosting)[^.,;\n]{0,55}/gi,
    category: "responsibility",
    buildTitle: (m) => `Client responsibility: ${m.trim()}`,
  },
  {
    regex:
      /\b(?:you|freelancer|designer|developer)\s+(?:will|'ll|need\s+to)\s+(?:write|create|source|shoot|handle|provide)[^.,;\n]{0,45}/gi,
    category: "responsibility",
    buildTitle: (m) => `Assigned responsibility: ${m.trim()}`,
  },
  // Explicit Constraints & Platform / Format Specs
  {
    regex:
      /\b(?:must|only|without|cannot|needs?\s+to\s+be|built\s+(?:in|with|on))\s+[^.,;\n]{3,55}/gi,
    category: "constraint",
    buildTitle: (m) => `Constraint: ${m.trim()}`,
  },
  {
    regex: /\b(?:16:9|9:16|1:1|4:5|1080p|4K|iOS|Android|Webflow|WordPress|Shopify|Figma|React|HubSpot|Salesforce|Zapier|Mailchimp|Airtable)\b/g,
    category: "constraint",
    useContextClassifier: true,
    buildTitle: (m, role) =>
      role === "existing-context"
        ? `Existing context: ${m.trim()}`
        : `Technical/platform spec: ${m.trim()}`,
  },
];

export function extractConfirmedFromRules(
  text: string,
  source: ItemSource = "rules"
): CandidateItem[] {
  const normalizedText = normalizeIndicDigits(text);
  const results: CandidateItem[] = [];
  const seenQuotes = new Set<string>();
  const rangeOrBoundQuantitySpans = findQuantityRangeOrBoundMatches(text);
  let counter = 1;

  for (const spec of CONFIRMED_PATTERNS) {
    const regex = new RegExp(spec.regex.source, spec.regex.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(normalizedText)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const rawQuote = text.slice(start, end).trim();
      if (rawQuote.length < 2) continue;

      // Guard: never mark one end of a quantity range/bound/estimate as an explicit confirmed quantity
      if (
        spec.isQuantityRule &&
        rangeOrBoundQuantitySpans.some((r) => start < r.end && end > r.start)
      ) {
        continue;
      }

      // Guard: never mark a hedged/tentative date ("ideally by Nov 15", "tentatively in 3 weeks") as confirmed
      if (spec.category === "date") {
        const beforeDate = text.slice(Math.max(0, start - 35), start);
        if (
          /\b(?:tentative(?:ly)?|aiming(?:\s+for)?|hoping(?:\s+to|\s+for)?|ideally|target(?:ing)?|roughly|approx(?:imately)?|around|maybe|possibly|probably|if\s+possible)\s*$/i.test(
            beforeDate.trim()
          )
        ) {
          continue;
        }
      }

      const role: MentionRole = spec.useContextClassifier
        ? classifyMentionContext(text, start, end)
        : "requested";

      if (role === "negated" || role === "reference") {
        // Negated items become explicit scope constraints; references stay style context (not deliverables)
        if (role === "negated") {
          const negKey = `constraint:excluded:${rawQuote.toLowerCase()}`;
          if (!seenQuotes.has(negKey)) {
            seenQuotes.add(negKey);
            results.push({
              id: makeId("confirmed-rule", counter++),
              status: "confirmed",
              category: "constraint",
              title: `Excluded from scope: ${rawQuote}`,
              quote: rawQuote,
              source,
            });
          }
        }
        continue;
      }

      const category: ItemCategory =
        role === "existing-context" ? "constraint" : spec.category;

      const key = `${category}:${rawQuote.toLowerCase()}`;
      if (seenQuotes.has(key)) continue;
      seenQuotes.add(key);

      results.push({
        id: makeId("confirmed-rule", counter++),
        status: "confirmed",
        category,
        title: spec.buildTitle(rawQuote, role),
        quote: rawQuote,
        note: spec.note,
        source,
      });
    }
  }

  return results;
}

const FORMAT_SPEC_RE =
  /\b(?:svg|png|jpe?g|webp|pdf|figma|eps|psd|mp4|mov|prores|4k|1080p|vector|high[-\s]?res(?:olution)?|google\s+docs?|word\s+doc|docx|markdown|csv|json|zip|brand\s+(?:book|guidelines)|style\s+guide)\b/i;

const DELIVERY_DATE_IN_SENTENCE_RE =
  /\b(?:today|tomorrow|this\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:by|on|before)\s+(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}|kickoff)|in\s+\d+\s+(?:hours?|days?|weeks?)|within\s+\d+\s+(?:hours?|days?|weeks?))\b/i;

const ASSET_QUANTITY_RE =
  /\b(?:\d[\d,]*\s*(?:[a-z0-9-]+\s+){0,2}(?:photos?|images?|pictures?|pics?|files?|assets?|clips?|videos?|pages?|posts?|articles?|words?|seconds?|sec|minutes?|min|logos?|concepts?)|all\s+\d+)\b/i;

/**
 * For confirmed client/freelancer responsibilities, asks ONLY about missing
 * practical details (format, quantity, or delivery date) not yet stated.
 */
export function buildResponsibilityFollowUpItems(
  confirmedItems: Item[],
  fullText: string,
  source: ItemSource = "rules"
): CandidateItem[] {
  const confirmedResp = confirmedItems.filter(
    (i) => i.status === "confirmed" && i.category === "responsibility"
  );
  if (confirmedResp.length === 0) return [];

  const followUps: CandidateItem[] = [];
  const seenSubjects = new Set<string>();
  let counter = 1;

  for (const resp of confirmedResp) {
    const quote = (resp.quote ?? resp.title).trim();
    const assetGlobalRe =
      /\b(?:raw\s+footage|footage|photos?|images?|copy|written\s+content|text|logo(?:\s+and\s+branding)?|branding|brand\s+guidelines|script|assets|domain|hosting)\b/gi;
    const matchedAssets = Array.from(quote.matchAll(assetGlobalRe)).map((m) =>
      m[0].toLowerCase()
    );
    const uniqueAssets = Array.from(new Set(matchedAssets));
    const subject =
      uniqueAssets.length > 1
        ? `${uniqueAssets.slice(0, -1).join(", ")} and ${uniqueAssets[uniqueAssets.length - 1]}`
        : uniqueAssets[0] ?? quote.toLowerCase();

    if (seenSubjects.has(subject)) continue;
    seenSubjects.add(subject);

    // Gather all sentences across the message (and any reply) that reference this responsibility/asset
    const sentences = fullText.split(/[.!?\n;]+/);
    const matchingSentences = sentences.filter((s) => {
      const lowerS = s.toLowerCase();
      return (
        lowerS.includes(quote.toLowerCase()) ||
        uniqueAssets.some((asset) =>
          new RegExp(`\\b${escapeRegex(asset)}\\b`, "i").test(s)
        )
      );
    });
    const contextSentence =
      matchingSentences.length > 0
        ? matchingSentences.join(" ").toLowerCase()
        : quote.toLowerCase();

    // Check which of format, quantity, and delivery date are already stated
    const hasFormat =
      FORMAT_SPEC_RE.test(contextSentence) ||
      (subject.includes("logo") && /\bbrand\s+guidelines\b/i.test(contextSentence));

    const quantityRelevant =
      !/^(?:logo|branding|brand\s+guidelines|domain|hosting|script)(?:\s+and\s+(?:logo|branding|brand\s+guidelines|domain|hosting|script))*$/i.test(
        subject
      );
    const hasQuantity =
      !quantityRelevant ||
      ASSET_QUANTITY_RE.test(contextSentence) ||
      /\b\d+\b/.test(quote);

    const hasDeliveryDate =
      DELIVERY_DATE_IN_SENTENCE_RE.test(contextSentence) &&
      !/\bonce\s+we\s+start\b/i.test(contextSentence);

    const missingParts: string[] = [];
    if (!hasFormat) {
      missingParts.push(
        subject.includes("copy") || subject.includes("text")
          ? "format (e.g. Google Doc, Markdown)"
          : subject.includes("footage")
            ? "file format/resolution"
            : "file format"
      );
    }
    if (!hasQuantity) {
      missingParts.push(
        subject.includes("footage")
          ? "approximate runtime or clip count"
          : subject.includes("copy") || subject.includes("text")
            ? "approximate word/page count"
            : "approximate quantity"
      );
    }
    if (!hasDeliveryDate) {
      missingParts.push("delivery date");
    }

    if (missingParts.length === 0) {
      continue;
    }

    const joinedMissing =
      missingParts.length === 1
        ? missingParts[0]
        : missingParts.length === 2
          ? `${missingParts[0]} and ${missingParts[1]}`
          : `${missingParts[0]}, ${missingParts[1]}, and ${missingParts[2]}`;

    // Verify a valid substring quote for the Quote-Verification Guard
    const quoteAnchor = uniqueAssets[0]
      ? quote.slice(quote.toLowerCase().indexOf(uniqueAssets[0]), quote.toLowerCase().indexOf(uniqueAssets[0]) + uniqueAssets[0].length)
      : quote;

    followUps.push({
      id: `resp-followup-${counter++}-${Math.random().toString(36).slice(2, 6)}`,
      status: "unclear",
      category: "responsibility",
      title: `Missing asset details: ${subject}`,
      quote: quoteAnchor,
      note: `Responsibility is confirmed ("${quote}"), but ${joinedMissing} ${missingParts.length === 1 ? "is" : "are"} not yet specified.`,
      question: `For the ${subject} you confirmed providing, what ${joinedMissing} should we expect?`,
      priority: 2,
      source,
    });
  }

  return followUps;
}

export function buildMissingChecklistItems(
  projectType: ProjectType,
  combinedText: string,
  confirmedItems: Item[],
  unclearItems: Item[] = []
): CandidateItem[] {
  const checklist = checklistsByType[projectType] ?? checklistsByType.other;
  const lowerText = normalizeIndicDigits(combinedText).toLowerCase();
  const confirmedCategories = new Set(confirmedItems.map((i) => i.category));
  const confirmedQuotesLower = normalizeIndicDigits(
    confirmedItems.map((i) => `${i.title} ${i.quote ?? ""}`).join(" ")
  ).toLowerCase();

  const hasTentativeTimeline = unclearItems.some(
    (i) =>
      i.category === "date" &&
      (/^Tentative timeline:/i.test(i.title) ||
        /\byou mentioned\b.*\bconfirm\b/i.test(i.question ?? ""))
  );

  const missing: CandidateItem[] = [];
  let counter = 1;

  for (const rule of checklist) {
    const settledByCategory = rule.settledByCategories.some((cat) =>
      confirmedCategories.has(cat)
    );

    const settledByKeyword = rule.settledKeywords.some((kw) => {
      const pattern = new RegExp(
        `${WB_START}${escapeRegex(kw)}${WB_END}`,
        "iu"
      );
      return pattern.test(lowerText) || pattern.test(confirmedQuotesLower);
    });

    // Special guard: for "pages" in website, generic word "page" only settles if there's an explicit count, "landing page", or >=2 page names
    let isSettled = settledByCategory || settledByKeyword;
    if (rule.key === "deadline" && hasTentativeTimeline) {
      isSettled = true;
    }
    if (projectType === "website" && rule.key === "pages") {
      const hasExplicitCount = new RegExp(
        `${WB_START}\\d+[-\\s]?(?:pages?|பக்க(?:ம்|ங்கள்)?|பக்க|पेज(?:ों)?|पन्नों|पन्ने|पन्ना)${WB_END}`,
        "iu"
      ).test(lowerText);
      const hasLandingPage = /\b(?:landing\s+page|one-?pager|single\s+page)\b/i.test(
        lowerText
      );
      const pageNamesMatched = [
        "home",
        "about",
        "services",
        "pricing",
        "contact",
        "blog",
        "portfolio",
        "faq",
      ].filter((name) => new RegExp(`\\b${name}\\b`, "i").test(lowerText));
      isSettled =
        hasExplicitCount || hasLandingPage || pageNamesMatched.length >= 2;
    }

    if (projectType === "content" && rule.key === "quantity") {
      isSettled = new RegExp(
        `${WB_START}\\d+\\s+(?:articles?|blog\\s+posts?|posts?|emails?|pages?|pieces?|descriptions?|கட்டுரை(?:கள்)?|பதிவு(?:கள்)?|लेख|ब्लॉग|पोस्ट)${WB_END}`,
        "iu"
      ).test(lowerText);
    }

    if (projectType === "video" && rule.key === "length") {
      isSettled = new RegExp(
        `${WB_START}\\d+\\s*(?:s|sec|seconds?|m|min|minutes?|வினாடி(?:கள்)?|நிமிடம்|நிமிடங்கள்|सेकंड|मिनट)${WB_END}`,
        "iu"
      ).test(lowerText);
    }

    if (!isSettled) {
      missing.push({
        id: makeId("missing-rule", counter++),
        status: "missing",
        category: rule.category,
        title: rule.title,
        note: rule.note,
        question: rule.question,
        priority: rule.priority,
        source: "rules",
      });
    }
  }

  return missing;
}
