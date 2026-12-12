import {
  deduplicateClientQuestions,
  type DeduplicatedQuestion,
} from "../../../shared/questionDeduplicator.ts";
import type { Analysis, Item, ItemCategory, Priority, ProjectType } from "../../../shared/schema.ts";

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  website: "Website",
  app: "App",
  design: "Design",
  content: "Content",
  video: "Video",
  other: "Other",
};

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  deliverable: "Deliverable",
  feature: "Feature",
  constraint: "Constraint",
  date: "Timeline / Date",
  responsibility: "Responsibility",
  budget: "Budget",
  scope: "Scope",
  style: "Style",
  other: "Other",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  1: "P1 · Must answer first",
  2: "P2 · Needed before quoting",
  3: "P3 · Can follow",
};

export interface BriefSections {
  projectTypeLabel: string;
  deliverables: Item[];
  scopeAndFeatures: Item[];
  existingContext: Item[];
  timeline: Item[];
  budget: Item[];
  responsibilities: Item[];
  constraintsAndStyle: Item[];
  openItemsCount: number;
}

const EXISTING_CONTEXT_TITLE_RE = /^existing\s+(?:context|system|asset|integration):/i;

export function isExistingContextTitle(title: string): boolean {
  return EXISTING_CONTEXT_TITLE_RE.test(title.trim());
}

function normalizeBriefConcept(item: Pick<Item, "title" | "quote">): string {
  const raw = (
    item.quote ||
    item.title.replace(
      /^(?:Requested deliverable|Requested feature|Existing context|Existing system|Existing asset|Existing integration|Constraint|Technical\/platform spec|Explicit quantity):\s*/i,
      ""
    )
  )
    .toLowerCase()
    .replace(/\b(?:a|an|the|new|our|my|this|their)\b/gi, " ")
    .replace(/\bweb\s+site\b/gi, "website")
    .replace(/\b(?:websites?)\b/gi, "website")
    .replace(/\b(?:landing\s+pages?|one-?pager|single\s+page)\b/gi, "landing page")
    .replace(/\b(?:online\s+booking|appointment\s+booking|booking\s+system|booking)\b/gi, "booking system")
    .replace(/\b(?:contact\s+form|inquiry\s+form)\b/gi, "contact form")
    .replace(/\b(?:user\s+login|login|authentication|user\s+accounts?)\b/gi, "authentication")
    .replace(/\b(?:payments?|payment\s+processing|checkout)\b/gi, "payments")
    .replace(/\s+/g, " ")
    .trim();
  return raw;
}

function deduplicateBriefSectionItems(items: Item[]): Item[] {
  const seen: Item[] = [];
  for (const item of items) {
    const concept = normalizeBriefConcept(item);
    const dup = seen.some((existing) => {
      const existingConcept = normalizeBriefConcept(existing);
      if (concept.length >= 3 && existingConcept === concept) {
        return true;
      }
      return existing.title.trim().toLowerCase() === item.title.trim().toLowerCase();
    });
    if (!dup) {
      seen.push(item);
    }
  }
  return seen;
}

export function buildConfirmedBriefSections(analysis: Analysis): BriefSections {
  const confirmed = analysis.items.filter((item) => item.status === "confirmed");
  const openItemsCount = analysis.items.filter(
    (item) => item.status === "unclear" || item.status === "missing"
  ).length;

  const existingContext = deduplicateBriefSectionItems(
    confirmed.filter((i) => isExistingContextTitle(i.title))
  );

  const deliverables = deduplicateBriefSectionItems(
    confirmed.filter(
      (i) => i.category === "deliverable" && !isExistingContextTitle(i.title)
    )
  );

  const scopeAndFeatures = deduplicateBriefSectionItems(
    confirmed.filter(
      (i) =>
        (i.category === "scope" || i.category === "feature") &&
        !isExistingContextTitle(i.title)
    )
  );

  return {
    projectTypeLabel: PROJECT_TYPE_LABELS[analysis.projectType],
    deliverables,
    scopeAndFeatures,
    existingContext,
    timeline: confirmed.filter((i) => i.category === "date"),
    budget: confirmed.filter((i) => i.category === "budget"),
    responsibilities: confirmed.filter((i) => i.category === "responsibility"),
    constraintsAndStyle: confirmed.filter(
      (i) =>
        !isExistingContextTitle(i.title) &&
        (i.category === "constraint" ||
          i.category === "style" ||
          i.category === "other")
    ),
    openItemsCount,
  };
}

function formatConfirmedLines(items: Item[]): string[] {
  if (items.length === 0) {
    return ["- To be confirmed"];
  }
  return items.map((item) =>
    item.quote
      ? `- ${item.title} (Evidence: "${item.quote}")`
      : `- ${item.title}`
  );
}

export function formatDraftBriefMarkdown(
  analysis: Analysis,
  customDeliverables: string[] = []
): string {
  const sections = buildConfirmedBriefSections(analysis);

  const deliverableLines =
    sections.deliverables.length > 0 || customDeliverables.length > 0
      ? [
          ...sections.deliverables.map((item) =>
            item.quote
              ? `- [ ] ${item.title} (Evidence: "${item.quote}")`
              : `- [ ] ${item.title}`
          ),
          ...customDeliverables.map((line) => `- [ ] ${line}`),
        ]
      : ["- [ ] To be confirmed"];

  const unresolved = analysis.items.filter((i) => i.status !== "confirmed");
  const unresolvedLines =
    unresolved.length > 0
      ? unresolved.map(
          (i) =>
            `- ${i.title}: To be confirmed${i.quote ? ` (Flagged from: "${i.quote}")` : ""}`
        )
      : ["- None — all tracked items confirmed."];

  return [
    `# Project Brief — ${sections.projectTypeLabel}`,
    `Status: ${sections.openItemsCount > 0 ? "Draft (Items To be confirmed)" : "Confirmed"}`,
    "",
    "## Confirmed Deliverables Checklist",
    ...deliverableLines,
    "",
    "## Scope & Features (Confirmed Only)",
    ...formatConfirmedLines(sections.scopeAndFeatures),
    "",
    "## Existing Project Context",
    ...formatConfirmedLines(sections.existingContext),
    "",
    "## Timeline & Deadlines",
    ...formatConfirmedLines(sections.timeline),
    "",
    "## Budget",
    ...formatConfirmedLines(sections.budget),
    "",
    "## Responsibilities & Client Inputs",
    ...formatConfirmedLines(sections.responsibilities),
    "",
    "## Technical Constraints & Style",
    ...formatConfirmedLines(sections.constraintsAndStyle),
    "",
    "## Unresolved Items (To be confirmed)",
    ...unresolvedLines,
  ].join("\n");
}

export function formatDeliverablesChecklistText(
  analysis: Analysis,
  customDeliverables: string[] = []
): string {
  const sections = buildConfirmedBriefSections(analysis);
  const confirmed = [...sections.deliverables, ...sections.scopeAndFeatures];

  if (confirmed.length === 0 && customDeliverables.length === 0) {
    return "Deliverables Checklist\n- [ ] To be confirmed";
  }

  return [
    "Deliverables Checklist",
    ...confirmed.map((item) =>
      item.quote
        ? `- [ ] ${item.title} — "${item.quote}"`
        : `- [ ] ${item.title}`
    ),
    ...customDeliverables.map((line) => `- [ ] ${line}`),
  ].join("\n");
}

export function formatClientQuestionsEmail(
  itemsOrQuestions: Item[] | DeduplicatedQuestion[],
  selectedIds?: Set<string>,
  projectType?: ProjectType,
  editedQuestions?: Record<string, string>
): string {
  const deduplicated: DeduplicatedQuestion[] =
    itemsOrQuestions.length > 0 && "sourceItemIds" in itemsOrQuestions[0]
      ? (itemsOrQuestions as DeduplicatedQuestion[])
      : deduplicateClientQuestions(itemsOrQuestions as Item[], projectType);

  const questions = deduplicated
    .map((q) => ({
      ...q,
      question: editedQuestions?.[q.id]?.trim() || q.question,
    }))
    .filter((q) => !selectedIds || selectedIds.has(q.id))
    .sort((a, b) => a.priority - b.priority);

  if (questions.length === 0) {
    return "No open questions — all items are confirmed.";
  }

  const p1 = questions.filter((q) => q.priority === 1);
  const p2 = questions.filter((q) => q.priority === 2);
  const p3 = questions.filter((q) => q.priority === 3);

  const lines: string[] = [
    "Thanks for sharing your project details! Before I put together an accurate scope, timeline, and quote, could you clarify a few quick points?",
    "",
  ];

  let idx = 1;
  if (p1.length > 0) {
    lines.push("Must clarify first:");
    for (const q of p1) {
      lines.push(`${idx++}. ${q.question}`);
    }
    lines.push("");
  }

  if (p2.length > 0) {
    lines.push("Needed before quoting:");
    for (const q of p2) {
      lines.push(`${idx++}. ${q.question}`);
    }
    lines.push("");
  }

  if (p3.length > 0) {
    lines.push("Helpful follow-up details:");
    for (const q of p3) {
      lines.push(`${idx++}. ${q.question}`);
    }
    lines.push("");
  }

  lines.push("Once these are confirmed, I will send over a firm scope and timeline.");
  return lines.join("\n");
}

export const SAMPLE_REQUESTS: Array<{
  id: string;
  label: string;
  text: string;
}> = [
  {
    id: "website",
    label: "Vague Website Inquiry",
    text: "Hi! We need a modern, clean website for our dental clinic with a contact form and online booking, etc. Nothing crazy, just simple and professional, and we'd love it quickly. I will send the photos once we start, and we need something affordable.",
  },
  {
    id: "app",
    label: "Mixed App Request",
    text: "Looking for a scalable, user-friendly mobile app for iOS and Android with user login, Stripe payments, and a simple dashboard. Budget is $4,500 and we want to launch by November 15. We'll provide the logo and branding, and need a few extra features we can figure out soon.",
  },
  {
    id: "video",
    label: "Video Promo Brief",
    text: "Hey, can you edit a cinematic promo video for our product launch this week? We need 16:9 and 9:16 versions for YouTube and Instagram Reels, with some subtitles and background music. I will send our raw footage tomorrow, let's keep pricing reasonable.",
  },
];
