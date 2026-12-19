import { translateQuestionToClientLanguage } from "../../../shared/language.ts";
import {
  deduplicateClientQuestions,
  type DeduplicatedQuestion,
} from "../../../shared/questionDeduplicator.ts";
import type {
  Analysis,
  Conflict,
  DetectedLanguage,
  Item,
  ItemCategory,
  Priority,
  ProjectType,
} from "../../../shared/schema.ts";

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

export function isItemInConflict(
  item: Pick<Item, "start" | "end"> & { source?: Item["source"] },
  conflicts?: Conflict[]
): boolean {
  if (!conflicts || conflicts.length === 0) return false;
  if (item.source === "client-reply") return false;
  if (typeof item.start !== "number" || typeof item.end !== "number") {
    return false;
  }
  return conflicts.some((conflict) =>
    conflict.quotes.some((q) => item.start! < q.end && item.end! > q.start)
  );
}

export interface EvidenceCounts {
  all: number;
  confirmed: number;
  unclear: number;
  missing: number;
  inConflict: number;
}

export function countEvidenceItems(
  items: Item[],
  conflicts?: Conflict[]
): EvidenceCounts {
  let confirmed = 0;
  let unclear = 0;
  let missing = 0;
  let inConflict = 0;

  for (const item of items) {
    if (item.status === "confirmed") {
      if (isItemInConflict(item, conflicts)) {
        inConflict += 1;
      } else {
        confirmed += 1;
      }
    } else if (item.status === "unclear") {
      unclear += 1;
    } else {
      missing += 1;
    }
  }

  return {
    all: items.length,
    confirmed,
    unclear,
    missing,
    inConflict,
  };
}

export function buildConfirmedBriefSections(analysis: Analysis): BriefSections {
  const conflicts = analysis.conflicts ?? [];
  const counts = countEvidenceItems(analysis.items, conflicts);
  const confirmed = analysis.items.filter(
    (item) => item.status === "confirmed" && !isItemInConflict(item, conflicts)
  );
  const openItemsCount = counts.unclear + counts.missing;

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

const CONFLICT_FALLBACK_TEXT =
  "To be confirmed (conflicting statements, see Conflicting Statements below)";

function formatConfirmedLines(
  items: Item[],
  fallbackText = "- To be confirmed"
): string[] {
  if (items.length === 0) {
    return [fallbackText];
  }
  return items.map((item) =>
    item.quote
      ? `- ${item.title} (Evidence: "${item.quote}")`
      : `- ${item.title}`
  );
}

export interface EditableBriefFields {
  overview: string;
  confirmedScope: string;
  requiredFeatures: string;
  pagesAndDeliverables: string;
  existingContext: string;
  contentResponsibilities: string;
  constraintsAndExclusions: string;
  deadline: string;
  budget: string;
  definitionOfDone: string;
  notes: string;
}

function itemsToEditableText(
  items: Item[],
  emptyText = "To be confirmed"
): string {
  if (items.length === 0) return emptyText;
  return items
    .map((item) =>
      item.quote ? `${item.title} (Evidence: "${item.quote}")` : item.title
    )
    .join("\n");
}

export function buildEditableBriefFields(analysis: Analysis): EditableBriefFields {
  const sections = buildConfirmedBriefSections(analysis);
  const conflicts = analysis.conflicts ?? [];
  const conflictCount = conflicts.length;
  const totalToBeConfirmed = sections.openItemsCount + conflictCount;

  const hasBudgetConflict = conflicts.some((c) => c.kind === "budget");
  const hasDeadlineConflict = conflicts.some((c) => c.kind === "deadline");
  const hasScopeOrQtyConflict = conflicts.some(
    (c) => c.kind === "quantity" || c.kind === "scope"
  );

  const confirmedScopeOnly = sections.scopeAndFeatures.filter(
    (i) => i.category === "scope"
  );
  const confirmedFeaturesOnly = sections.scopeAndFeatures.filter(
    (i) => i.category === "feature"
  );
  const constraintsAndExclusions = sections.constraintsAndStyle.filter(
    (i) => i.category === "constraint"
  );
  const definitionOfDoneItems = sections.constraintsAndStyle.filter((i) =>
    /\b(?:sign-?off|approval|definition\s+of\s+done|acceptance|launch-?ready)\b/i.test(
      `${i.title} ${i.quote ?? ""}`
    )
  );

  const shownConfirmedIds = new Set<string>([
    ...sections.deliverables.map((i) => i.id),
    ...confirmedScopeOnly.map((i) => i.id),
    ...confirmedFeaturesOnly.map((i) => i.id),
    ...sections.existingContext.map((i) => i.id),
    ...sections.responsibilities.map((i) => i.id),
    ...constraintsAndExclusions.map((i) => i.id),
    ...sections.timeline.map((i) => i.id),
    ...sections.budget.map((i) => i.id),
    ...definitionOfDoneItems.map((i) => i.id),
  ]);
  const confirmedCount = shownConfirmedIds.size;
  const countsSummary =
    conflictCount > 0
      ? `${confirmedCount} confirmed, ${totalToBeConfirmed} to be confirmed, ${conflictCount} conflicting`
      : `${confirmedCount} confirmed, ${sections.openItemsCount} to be confirmed`;

  return {
    overview: `${sections.projectTypeLabel} project brief built strictly from confirmed client statements (${countsSummary}).`,
    confirmedScope: itemsToEditableText(
      confirmedScopeOnly,
      hasScopeOrQtyConflict ? CONFLICT_FALLBACK_TEXT : "To be confirmed"
    ),
    requiredFeatures: itemsToEditableText(confirmedFeaturesOnly),
    pagesAndDeliverables: itemsToEditableText(sections.deliverables),
    existingContext: itemsToEditableText(sections.existingContext),
    contentResponsibilities: itemsToEditableText(sections.responsibilities),
    constraintsAndExclusions: itemsToEditableText(constraintsAndExclusions, ""),
    deadline: itemsToEditableText(
      sections.timeline,
      hasDeadlineConflict ? CONFLICT_FALLBACK_TEXT : "To be confirmed"
    ),
    budget: itemsToEditableText(
      sections.budget,
      hasBudgetConflict ? CONFLICT_FALLBACK_TEXT : "To be confirmed"
    ),
    definitionOfDone: itemsToEditableText(definitionOfDoneItems),
    notes: "",
  };
}

export const STANDARD_DELIVERABLES_BY_TYPE: Record<ProjectType, string[]> = {
  website: [
    "Sitemap & page structure",
    "Wireframes or layout direction",
    "Responsive UI design (desktop & mobile)",
    "Website build & CMS/page setup",
    "Contact forms & third-party integrations",
    "On-page SEO basics, speed & QA testing",
    "Domain/hosting launch & handover",
  ],
  app: [
    "User flows & screen wireframes",
    "UI design system & clickable prototype",
    "Authentication & role-based access",
    "Core app screens & API/data integration",
    "Error states, empty states & QA testing",
    "Store / production build & deployment setup",
    "Technical documentation & handover",
  ],
  design: [
    "Creative direction & moodboard",
    "Initial design concepts",
    "Selected concept refinement & revision rounds",
    "Typography, color palette & style specs",
    "Final source files (e.g. Figma / AI / EPS)",
    "Print or web-ready export formats",
    "Usage guidelines / brand sheet",
  ],
  content: [
    "Content brief & target audience angle",
    "Outline & headline options",
    "First draft copy for each deliverable",
    "SEO metadata & keyword placement",
    "Fact-checking & internal/external links",
    "Revision rounds & tone alignment",
    "Final formatted delivery (Docs / Markdown / CMS)",
  ],
  video: [
    "Concept outline / shot or edit plan",
    "Rough cut assembly & pacing",
    "Motion graphics, titles & lower thirds",
    "Color correction & audio mixing",
    "Subtitles / captions & music licensing",
    "Review cuts & revision rounds",
    "Final platform exports (aspect ratios & codecs)",
  ],
  other: [
    "Discovery & scope definition document",
    "Initial milestone plan & timeline",
    "Core deliverable drafts / prototypes",
    "Review checkpoints & revision rounds",
    "Quality assurance & verification",
    "Final deliverable package",
    "Handoff notes & documentation",
  ],
};

export function getStandardDeliverablesToAgree(projectType: ProjectType): string[] {
  return STANDARD_DELIVERABLES_BY_TYPE[projectType] ?? STANDARD_DELIVERABLES_BY_TYPE.other;
}

function formatEditableSectionLines(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return ["- To be confirmed"];
  return trimmed
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.startsWith("-") ? line : `- ${line}`));
}

export function formatEditableBriefMarkdown(
  analysis: Analysis,
  fields: EditableBriefFields,
  customDeliverables: string[] = [],
  originalText = ""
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

  const standardDeliverableLines = getStandardDeliverablesToAgree(
    analysis.projectType
  ).map((item) => `- ${item} — To be confirmed`);

  const unresolved = analysis.items.filter((i) => i.status !== "confirmed");
  const unresolvedLines =
    unresolved.length > 0
      ? unresolved.map(
          (i) =>
            `- ${i.title}: To be confirmed${i.quote ? ` (Flagged from: "${i.quote}")` : ""}`
        )
      : ["- None — all tracked items confirmed."];

  const conflicts = analysis.conflicts ?? [];
  const lines = [
    `# Project Brief — ${sections.projectTypeLabel}`,
    `Status: ${sections.openItemsCount + conflicts.length > 0 ? "Draft (Items To be confirmed)" : "Confirmed"}`,
    "",
    "## Project Overview",
    fields.overview.trim() || "To be confirmed",
    "",
    "## Pages & Deliverables",
    ...formatEditableSectionLines(fields.pagesAndDeliverables),
    "",
    "## Confirmed Scope",
    ...formatEditableSectionLines(fields.confirmedScope),
    "",
    "## Required Features",
    ...formatEditableSectionLines(fields.requiredFeatures),
    "",
    "## Existing Project Context",
    ...formatEditableSectionLines(fields.existingContext),
    "",
    "## Content Responsibilities",
    ...formatEditableSectionLines(fields.contentResponsibilities),
    ...(fields.constraintsAndExclusions.trim()
      ? [
          "",
          "## Constraints & Exclusions",
          ...formatEditableSectionLines(fields.constraintsAndExclusions),
        ]
      : []),
    "",
    "## Deadline",
    ...formatEditableSectionLines(fields.deadline),
    "",
    "## Budget",
    ...formatEditableSectionLines(fields.budget),
    "",
    "## Definition of Done",
    ...formatEditableSectionLines(fields.definitionOfDone),
  ];

  if (fields.notes.trim()) {
    lines.push("", "## Notes", ...formatEditableSectionLines(fields.notes));
  }

  lines.push(
    "",
    "## Confirmed Deliverables Checklist",
    ...deliverableLines,
    "",
    "## Standard deliverables to agree (To be confirmed)",
    ...standardDeliverableLines,
    "",
    "## Unresolved Items (To be confirmed)",
    ...unresolvedLines
  );

  if (conflicts.length > 0) {
    lines.push(
      "",
      "## Conflicting Statements",
      ...conflicts.map(
        (c) =>
          `- ${c.title}: "${c.quotes[0].quote}" [${c.quotes[0].start}..${c.quotes[0].end}] vs "${c.quotes[1].quote}" [${c.quotes[1].start}..${c.quotes[1].end}] — To be confirmed — Ask: ${c.question}`
      )
    );
  }

  lines.push(
    "",
    "## Original Client Request",
    originalText.length > 0 ? originalText : "To be confirmed"
  );

  return lines.join("\n");
}

export function computeChecklistProgress(
  taskIds: string[],
  checkedMap: Record<string, boolean>
): { total: number; completed: number; percentage: number } {
  const total = taskIds.length;
  if (total === 0) {
    return { total: 0, completed: 0, percentage: 0 };
  }
  const completed = taskIds.filter((id) => Boolean(checkedMap[id])).length;
  return {
    total,
    completed,
    percentage: Math.round((completed / total) * 100),
  };
}

export function formatDraftBriefMarkdown(
  analysis: Analysis,
  customDeliverables: string[] = [],
  originalText = ""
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

  const standardDeliverableLines = getStandardDeliverablesToAgree(
    analysis.projectType
  ).map((item) => `- ${item} — To be confirmed`);

  const unresolved = analysis.items.filter((i) => i.status !== "confirmed");
  const unresolvedLines =
    unresolved.length > 0
      ? unresolved.map(
          (i) =>
            `- ${i.title}: To be confirmed${i.quote ? ` (Flagged from: "${i.quote}")` : ""}`
        )
      : ["- None — all tracked items confirmed."];

  const conflicts = analysis.conflicts ?? [];
  const hasBudgetConflict = conflicts.some((c) => c.kind === "budget");
  const hasDeadlineConflict = conflicts.some((c) => c.kind === "deadline");
  const hasScopeOrQtyConflict = conflicts.some(
    (c) => c.kind === "quantity" || c.kind === "scope"
  );
  const conflictLines =
    conflicts.length > 0
      ? [
          "",
          "## Conflicting Statements",
          ...conflicts.map(
            (c) =>
              `- ${c.title}: "${c.quotes[0].quote}" [${c.quotes[0].start}..${c.quotes[0].end}] vs "${c.quotes[1].quote}" [${c.quotes[1].start}..${c.quotes[1].end}] — To be confirmed — Ask: ${c.question}`
          ),
        ]
      : [];

  const constraintsAndExclusions = sections.constraintsAndStyle.filter(
    (i) => i.category === "constraint"
  );
  const constraintsExclusionsLines =
    constraintsAndExclusions.length > 0
      ? [
          "",
          "## Constraints & Exclusions",
          ...formatConfirmedLines(constraintsAndExclusions),
        ]
      : [];

  return [
    `# Project Brief — ${sections.projectTypeLabel}`,
    `Status: ${sections.openItemsCount + conflicts.length > 0 ? "Draft (Items To be confirmed)" : "Confirmed"}`,
    "",
    "## Confirmed Deliverables Checklist",
    ...deliverableLines,
    "",
    "## Standard deliverables to agree (To be confirmed)",
    ...standardDeliverableLines,
    "",
    "## Scope & Features (Confirmed Only)",
    ...formatConfirmedLines(
      sections.scopeAndFeatures,
      hasScopeOrQtyConflict ? `- ${CONFLICT_FALLBACK_TEXT}` : "- To be confirmed"
    ),
    "",
    "## Existing Project Context",
    ...formatConfirmedLines(sections.existingContext),
    "",
    "## Timeline & Deadlines",
    ...formatConfirmedLines(
      sections.timeline,
      hasDeadlineConflict ? `- ${CONFLICT_FALLBACK_TEXT}` : "- To be confirmed"
    ),
    "",
    "## Budget",
    ...formatConfirmedLines(
      sections.budget,
      hasBudgetConflict ? `- ${CONFLICT_FALLBACK_TEXT}` : "- To be confirmed"
    ),
    "",
    "## Responsibilities & Client Inputs",
    ...formatConfirmedLines(sections.responsibilities),
    ...constraintsExclusionsLines,
    "",
    "## Technical Constraints & Style",
    ...formatConfirmedLines(sections.constraintsAndStyle),
    "",
    "## Unresolved Items (To be confirmed)",
    ...unresolvedLines,
    ...conflictLines,
    "",
    "## Original Client Request",
    originalText.length > 0 ? originalText : "To be confirmed",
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
  editedQuestions?: Record<string, string>,
  clientLanguage: DetectedLanguage = "en"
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

  const translateTarget =
    clientLanguage === "ta" || clientLanguage === "hi" ? clientLanguage : null;

  const pushQuestionLines = (num: number, q: DeduplicatedQuestion) => {
    lines.push(`${num}. ${q.question}`);
    if (translateTarget) {
      lines.push(`   ${translateQuestionToClientLanguage(q, translateTarget)}`);
    }
  };

  let idx = 1;
  if (p1.length > 0) {
    lines.push("Must clarify first:");
    for (const q of p1) {
      pushQuestionLines(idx++, q);
    }
    lines.push("");
  }

  if (p2.length > 0) {
    lines.push("Needed before quoting:");
    for (const q of p2) {
      pushQuestionLines(idx++, q);
    }
    lines.push("");
  }

  if (p3.length > 0) {
    lines.push("Helpful follow-up details:");
    for (const q of p3) {
      pushQuestionLines(idx++, q);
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

export const COPY_FAILED_MESSAGE =
  "Copy failed. Select the text and copy it manually.";

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to hidden textarea + document.execCommand("copy")
    }
  }

  if (typeof document === "undefined") {
    return false;
  }

  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.setAttribute("aria-hidden", "true");
    textarea.className =
      "fixed -left-[9999px] top-0 opacity-0 pointer-events-none";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return Boolean(document.execCommand("copy"));
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}
