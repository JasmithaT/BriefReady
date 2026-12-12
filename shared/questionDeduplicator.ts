import type {
  Item,
  ItemCategory,
  Priority,
  ProjectType,
} from "./schema.ts";

export interface DeduplicatedQuestion {
  id: string;
  primaryItemId: string;
  sourceItemIds: string[];
  status: "unclear" | "missing";
  statuses: Array<"unclear" | "missing">;
  category: ItemCategory;
  title: string;
  question: string;
  priority: Priority;
  quotes: string[];
  mergedCount: number;
  intentKey?: string;
}

interface IntentDefinition {
  key: string;
  patterns: RegExp[];
  combinedQuestion: (projectType?: ProjectType) => string;
}

const INTENT_DEFINITIONS: IntentDefinition[] = [
  {
    key: "budget",
    patterns: [
      /\b(budget|allocated|spend|spending|afford|affordable|cheap|reasonable|price\s+range|rate\s+expectation|how\s+much)\b/i,
    ],
    combinedQuestion: () =>
      "What is your approved budget range for this project?",
  },
  {
    key: "timeline",
    patterns: [
      /\b(launch\s+date|target\s+date|deadline|delivery\s+date|delivery\s+schedule|due\s+date|when\s+do\s+you\s+need|turnaround|completed\s+by|exact\s+date|calendar\s+date|working\s+beta|first\s+cut|first\s+draft|which\s+exact\s+day)\b/i,
    ],
    combinedQuestion: () =>
      "What is your expected project launch date?",
  },
  {
    key: "revisions",
    patterns: [
      /\b(revisions?|rounds?\s+of\s+(?:edits?|revisions?|feedback)|edit\s+revisions?)\b/i,
    ],
    combinedQuestion: () =>
      "How many revision rounds should be included in the scope?",
  },
  {
    key: "style_references",
    patterns: [
      /\b(visual\s+style|visual\s+direction|visual\s+benchmark|reference\s+(?:site|sites|websites?|pieces?|videos?|links?)|examples?\s+(?:or\s+links|you\s+like)|aesthetic|what\s+does\s+["']?(?:modern|clean|minimal|minimalist|nice|beautiful|attractive|premium|creative|sleek|cinematic)["']?\s+(?:mean|look\s+like)|feel\s+["']?(?:nice|beautiful|attractive|premium|sleek)["']?|how\s+bold\s+or\s+experimental)\b/i,
    ],
    combinedQuestion: (projectType) =>
      projectType === "video"
        ? "Could you share 1–2 reference videos showing the visual pacing, lighting, and style you want?"
        : "Could you share 2–3 visual examples or reference links—plus any existing brand guidelines—to align on style?",
  },
  {
    key: "approval_signoff",
    patterns: [
      /\b(sign-?off|final\s+approval|definition\s+of\s+done|launch-?ready|acceptance\s+testing|constitutes\s+final)\b/i,
    ],
    combinedQuestion: () =>
      "Who holds final sign-off, and what criteria define completion for launch?",
  },
  {
    key: "domain_hosting",
    patterns: [
      /\b(domain|hosting|cms\s+account|platform\s+preference)\b/i,
    ],
    combinedQuestion: () =>
      "Do you already own a domain and hosting/CMS account, or do you have a platform preference?",
  },
  {
    key: "content_provider",
    patterns: [
      /\b(provide\s+all\s+final\s+text|copywriting\/stock|supply\s+all\s+raw\s+footage|scriptwriting)\b/i,
    ],
    combinedQuestion: (projectType) =>
      projectType === "video"
        ? "Will you supply all raw footage and the script, or should stock footage and scriptwriting be included?"
        : "Will you provide all final text copy and images, or should copywriting and image sourcing be included?",
  },
  {
    key: "open_ended_scope",
    patterns: [
      /\b(included\s+(?:under|in)\s+["']?(?:etc|and\s+so\s+on|simple|basic|standard)|remaining\s+items\s+covered\s+by\s+["']?etc|exact\s+deliverables\s+and\s+features\s+must\s+be\s+included|included\s+in\s+a\s+["']?simple["']?\s+version)\b/i,
    ],
    combinedQuestion: () =>
      "Which exact features and deliverables should be included in the initial scope, and what is out of scope?",
  },
  {
    key: "unquantified_count",
    patterns: [
      /\b(exact\s+(?:number|count)\s+(?:behind|does)\s+["']?(?:a\s+few|several|some|many)|how\s+many\s+exact\s+(?:items|pieces)|roughly\s+how\s+many\s+items)\b/i,
    ],
    combinedQuestion: (projectType) =>
      projectType === "content"
        ? "How many exact pieces of content do you need?"
        : projectType === "website"
          ? "How many exact pages or items do you need included?"
          : "What is the exact quantity of items or deliverables you need?",
  },
  {
    key: "platform_target",
    patterns: [
      /\b(which\s+platforms?\s+(?:must|do\s+you|should)|ios,\s*android,\s*(?:web|cross-platform))\b/i,
    ],
    combinedQuestion: () =>
      "Which platforms must v1 support—iOS, Android, web browser, or cross-platform?",
  },
];

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "before",
  "by",
  "can",
  "could",
  "do",
  "does",
  "expected",
  "for",
  "from",
  "have",
  "help",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "me",
  "must",
  "need",
  "needed",
  "of",
  "on",
  "or",
  "our",
  "please",
  "project",
  "share",
  "should",
  "so",
  "that",
  "the",
  "their",
  "there",
  "these",
  "this",
  "to",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "work",
  "working",
  "would",
  "you",
  "your",
]);

const CANONICAL_SYNONYMS: Record<string, string> = {
  allocated: "budget",
  cost: "budget",
  price: "budget",
  pricing: "budget",
  spend: "budget",
  spending: "budget",
  affordable: "budget",
  afford: "budget",
  cheap: "budget",
  reasonable: "budget",
  rate: "budget",
  investment: "budget",
  deadline: "timeline",
  date: "timeline",
  launch: "timeline",
  delivery: "timeline",
  schedule: "timeline",
  timeframe: "timeline",
  turnaround: "timeline",
  soon: "timeline",
  quickly: "timeline",
  asap: "timeline",
  urgent: "timeline",
  revisions: "revision",
  edits: "revision",
  feedback: "revision",
  examples: "reference",
  references: "reference",
  benchmark: "reference",
  inspiration: "reference",
  aesthetic: "style",
  visual: "style",
  look: "style",
  design: "style",
  modern: "style",
  clean: "style",
  minimal: "style",
  minimalist: "style",
  pages: "page",
  screens: "page",
  articles: "piece",
  posts: "piece",
  pieces: "piece",
  quantity: "count",
  number: "count",
  many: "count",
  several: "count",
  gateway: "provider",
  processor: "provider",
  supply: "provide",
  supplied: "provide",
  approval: "signoff",
  acceptance: "signoff",
  resolution: "format",
  dimensions: "format",
  filetype: "format",
  tentative: "tentative",
  tentatively: "tentative",
};

function tokenizeCanonical(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const tokens = new Set<string>();
  for (const raw of words) {
    const mapped = CANONICAL_SYNONYMS[raw] ?? raw;
    tokens.add(mapped);
  }
  return tokens;
}

export function detectQuestionIntent(
  item: Pick<Item, "question" | "title" | "category">
): string | undefined {
  const haystack = `${item.question ?? ""} ${item.title}`;
  for (const def of INTENT_DEFINITIONS) {
    if (def.patterns.some((p) => p.test(haystack))) {
      return def.key;
    }
  }
  return undefined;
}

export function computeQuestionSimilarity(a: string, b: string): number {
  const tokensA = tokenizeCanonical(a);
  const tokensB = tokenizeCanonical(b);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  if (intersection === 0) return 0;

  const minSize = Math.min(tokensA.size, tokensB.size);
  const unionSize = new Set([...tokensA, ...tokensB]).size;

  const overlapCoeff = intersection / minSize;
  const jaccard = intersection / unionSize;

  // Weight overlap coefficient when one question is a concise phrasing of the other
  return 0.65 * overlapCoeff + 0.35 * jaccard;
}

function isTentativeTimelineQuestion(item: Pick<Item, "title" | "question" | "category">): boolean {
  if (item.category !== "date") return false;
  const hay = `${item.title} ${item.question ?? ""}`;
  return /\btentative\b|\block\s+(?:that|this)\s+in\b|\bconfirm\s+(?:that|this)\s+(?:as\s+(?:a|the)\s+)?target\b|\byou\s+mentioned\b/i.test(
    hay
  );
}

function extractResponsibilityAssetKind(item: Pick<Item, "title" | "question">): string | undefined {
  const m = /\b(photos?|images?|copy|text|footage|logo|branding|script|domain|hosting)\b/i.exec(
    `${item.title} ${item.question ?? ""}`
  );
  return m?.[1]?.toLowerCase();
}

function chooseBestQuestionText(
  items: Item[],
  intentKey: string | undefined,
  projectType?: ProjectType
): string {
  if (items.length === 1) {
    return (items[0].question ?? "").trim();
  }

  // Always preserve tentative timeline confirmation wording instead of overwriting
  // with generic "What is your expected project launch date?"
  if (intentKey === "timeline") {
    const tentativeItem = items.find((i) => isTentativeTimelineQuestion(i));
    if (tentativeItem?.question?.trim()) {
      return tentativeItem.question.trim();
    }
  }

  if (intentKey) {
    const def = INTENT_DEFINITIONS.find((d) => d.key === intentKey);
    if (def) {
      return def.combinedQuestion(projectType);
    }
  }

  // Fallback for general semantic duplicates: pick the clearest mid-length question
  // preferring checklist/missing items over terse unclear prompts, or the longest specific question
  const sorted = [...items].sort((a, b) => {
    const qA = (a.question ?? "").trim();
    const qB = (b.question ?? "").trim();
    const scoreA =
      (a.status === "missing" ? 10 : 0) +
      Math.min(qA.length, 110) / 10;
    const scoreB =
      (b.status === "missing" ? 10 : 0) +
      Math.min(qB.length, 110) / 10;
    return scoreB - scoreA;
  });

  return (sorted[0].question ?? "").trim();
}

/**
 * Detects duplicate and semantically similar clarification questions across
 * rules and AI outputs, combining duplicates into one clear question while
 * keeping all unique requirements and organising into P1/P2/P3.
 */
export function deduplicateClientQuestions(
  items: Item[],
  projectType?: ProjectType
): DeduplicatedQuestion[] {
  const candidates = items.filter(
    (item) =>
      (item.status === "unclear" || item.status === "missing") &&
      Boolean(item.question?.trim())
  );

  interface Cluster {
    items: Item[];
    intentKey?: string;
    category: ItemCategory;
  }

  const clusters: Cluster[] = [];

  for (const item of candidates) {
    const intentKey = detectQuestionIntent(item);
    const qText = (item.question ?? "").trim();

    // 1. Match an existing cluster with the exact same semantic intent
    let targetCluster = intentKey
      ? clusters.find((c) => c.intentKey === intentKey)
      : undefined;

    // 2. Otherwise check semantic similarity against existing clusters
    if (!targetCluster) {
      let bestSim = 0;
      const itemAsset =
        item.category === "responsibility"
          ? extractResponsibilityAssetKind(item)
          : undefined;

      for (const cluster of clusters) {
        // Avoid merging two different explicit intents (e.g. quantity vs length)
        if (intentKey && cluster.intentKey && intentKey !== cluster.intentKey) {
          continue;
        }
        // Avoid merging responsibility questions targeting different client assets (e.g. photos vs copy)
        if (item.category === "responsibility" && cluster.category === "responsibility" && itemAsset) {
          const clusterAsset = extractResponsibilityAssetKind(cluster.items[0]);
          if (clusterAsset && clusterAsset !== itemAsset) {
            continue;
          }
        }
        for (const existing of cluster.items) {
          const sim = computeQuestionSimilarity(
            qText,
            existing.question ?? ""
          );
          const sameCategory = existing.category === item.category;
          const threshold = sameCategory ? 0.56 : 0.72;
          if (sim >= threshold && sim > bestSim) {
            bestSim = sim;
            targetCluster = cluster;
          }
        }
      }
    }

    if (targetCluster) {
      targetCluster.items.push(item);
      if (!targetCluster.intentKey && intentKey) {
        targetCluster.intentKey = intentKey;
      }
    } else {
      clusters.push({
        items: [item],
        intentKey,
        category: item.category,
      });
    }
  }

  const deduplicated: DeduplicatedQuestion[] = clusters.map((cluster) => {
    const sortedMembers = [...cluster.items].sort(
      (a, b) => (a.priority ?? 2) - (b.priority ?? 2)
    );
    const primary = sortedMembers[0];
    const highestPriority = sortedMembers.reduce<Priority>(
      (best, curr) => {
        const p = curr.priority ?? 2;
        return p < best ? p : best;
      },
      primary.priority ?? 2
    );

    const quotes = Array.from(
      new Set(
        sortedMembers
          .map((m) => m.quote?.trim())
          .filter((q): q is string => Boolean(q))
      )
    );

    const statuses = Array.from(
      new Set(
        sortedMembers.map((m) => m.status as "unclear" | "missing")
      )
    );

    return {
      id: sortedMembers.map((m) => m.id).join("+"),
      primaryItemId: primary.id,
      sourceItemIds: sortedMembers.map((m) => m.id),
      status: primary.status as "unclear" | "missing",
      statuses,
      category: primary.category,
      title: primary.title,
      question: chooseBestQuestionText(
        sortedMembers,
        cluster.intentKey,
        projectType
      ),
      priority: highestPriority,
      quotes,
      mergedCount: sortedMembers.length,
      intentKey: cluster.intentKey,
    };
  });

  return deduplicated.sort((a, b) => a.priority - b.priority);
}
