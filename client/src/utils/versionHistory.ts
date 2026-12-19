import type {
  Analysis,
  Conflict,
  Item,
  ItemCategory,
  ItemStatus,
} from "../../../shared/schema.ts";
import { isItemInConflict } from "./briefFormatter.ts";

export interface SnapshotCounts {
  confirmed: number;
  unclear: number;
  missing: number;
  inConflict: number;
  conflictCount: number;
  totalItems: number;
}

export interface VersionSnapshot {
  id: string;
  label: string;
  replyText: string;
  timestamp: string;
  analysis: Analysis;
}

export interface ResolvedChangeEntry {
  id: string;
  title: string;
  category: ItemCategory;
  previousStatus: ItemStatus | "in_conflict";
  resolvedIn: string;
  resolvedTitle?: string;
  quote?: string;
  start?: number;
  end?: number;
  source?: Item["source"];
}

export interface ItemChangeEntry {
  id: string;
  title: string;
  category: ItemCategory;
  status: ItemStatus;
  inConflict: boolean;
  label: string;
  quote?: string;
  start?: number;
  end?: number;
  source?: Item["source"];
  question?: string;
}

export interface ConflictChangeEntry {
  id: string;
  kind: Conflict["kind"];
  title: string;
  change: "appeared" | "disappeared";
  label: string;
  quotes: Conflict["quotes"];
  question: string;
}

export interface OpenItemEntry {
  kind: "unclear" | "missing" | "conflict";
  id: string;
  title: string;
  category?: ItemCategory;
  quote?: string;
  start?: number;
  end?: number;
  source?: Item["source"];
  question?: string;
  conflictQuotes?: Conflict["quotes"];
}

export interface SnapshotDiff {
  previousLabel: string;
  nextLabel: string;
  resolved: ResolvedChangeEntry[];
  stillUnclear: ItemChangeEntry[];
  added: ItemChangeEntry[];
  removed: ItemChangeEntry[];
  conflicts: ConflictChangeEntry[];
  stillOpen: OpenItemEntry[];
}

export function cloneAnalysis(analysis: Analysis): Analysis {
  if (typeof structuredClone === "function") {
    return structuredClone(analysis);
  }
  return JSON.parse(JSON.stringify(analysis)) as Analysis;
}

export function createSnapshot(params: {
  id?: string;
  label: string;
  replyText: string;
  analysis: Analysis;
  timestamp?: string;
}): VersionSnapshot {
  const randomSuffix = Math.random().toString(36).slice(2, 7);
  return {
    id: params.id ?? `snap-${Date.now()}-${randomSuffix}`,
    label: params.label,
    replyText: params.replyText,
    timestamp: params.timestamp ?? new Date().toISOString(),
    analysis: cloneAnalysis(params.analysis),
  };
}

export function normalizeItemTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, " ");
}

function getItemMatchKey(item: Pick<Item, "category" | "title">): string {
  return `${item.category}::${normalizeItemTitle(item.title)}`;
}

export function filterActiveConflicts(
  conflicts: Conflict[] | undefined,
  dismissedConflictIds?: Set<string>
): Conflict[] {
  const list = conflicts ?? [];
  if (!dismissedConflictIds || dismissedConflictIds.size === 0) {
    return list;
  }
  return list.filter((c) => !dismissedConflictIds.has(c.id));
}

export function getSnapshotCounts(
  analysis: Analysis,
  dismissedConflictIds?: Set<string>
): SnapshotCounts {
  const activeConflicts = filterActiveConflicts(
    analysis.conflicts,
    dismissedConflictIds
  );

  let confirmed = 0;
  let unclear = 0;
  let missing = 0;
  let inConflict = 0;

  for (const item of analysis.items) {
    if (isItemInConflict(item, activeConflicts)) {
      inConflict += 1;
    } else if (item.status === "confirmed") {
      confirmed += 1;
    } else if (item.status === "unclear") {
      unclear += 1;
    } else {
      missing += 1;
    }
  }

  return {
    confirmed,
    unclear,
    missing,
    inConflict,
    conflictCount: activeConflicts.length,
    totalItems: analysis.items.length,
  };
}

function isEffectiveConfirmed(item: Item, conflicts: Conflict[]): boolean {
  return item.status === "confirmed" && !isItemInConflict(item, conflicts);
}

function canConfirmedItemResolveGap(prevItem: Item, confirmedItem: Item): boolean {
  if (prevItem.category === confirmedItem.category) {
    return true;
  }
  // Responsibility asset follow-ups ask about format (constraint), quantity (scope), or delivery date (date)
  if (prevItem.id.startsWith("resp-followup-")) {
    return (
      confirmedItem.category === "date" ||
      confirmedItem.category === "constraint" ||
      confirmedItem.category === "scope" ||
      confirmedItem.category === "responsibility"
    );
  }
  // Page/count/length missing checklist items can be satisfied by deliverables or explicit quantities
  if (
    prevItem.status === "missing" &&
    prevItem.category === "scope" &&
    confirmedItem.category === "deliverable" &&
    /\b(?:page|pages|count|quantity|length|screen|screens|post|posts|article|articles)\b/i.test(
      `${prevItem.title} ${confirmedItem.title} ${confirmedItem.quote ?? ""}`
    )
  ) {
    return true;
  }
  return false;
}

function toItemChangeEntry(
  item: Item,
  label: string,
  conflicts: Conflict[]
): ItemChangeEntry {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    status: item.status,
    inConflict: isItemInConflict(item, conflicts),
    label,
    quote: item.quote,
    start: item.start,
    end: item.end,
    source: item.source,
    question: item.question,
  };
}

export function buildOpenItemsList(
  analysis: Analysis,
  dismissedConflictIds?: Set<string>
): OpenItemEntry[] {
  const activeConflicts = filterActiveConflicts(
    analysis.conflicts,
    dismissedConflictIds
  );
  const openItems: OpenItemEntry[] = [];

  for (const conflict of activeConflicts) {
    openItems.push({
      kind: "conflict",
      id: conflict.id,
      title: conflict.title,
      question: conflict.question,
      conflictQuotes: conflict.quotes,
    });
  }

  for (const item of analysis.items) {
    if (item.status === "unclear" || item.status === "missing") {
      openItems.push({
        kind: item.status,
        id: item.id,
        title: item.title,
        category: item.category,
        quote: item.quote,
        start: item.start,
        end: item.end,
        source: item.source,
        question: item.question,
      });
    }
  }

  return openItems;
}

export function diffSnapshots(
  previous: VersionSnapshot | null | undefined,
  next: VersionSnapshot | null | undefined,
  dismissedConflictIds?: Set<string>
): SnapshotDiff {
  if (!next) {
    return {
      previousLabel: previous?.label ?? "",
      nextLabel: "",
      resolved: [],
      stillUnclear: [],
      added: [],
      removed: [],
      conflicts: [],
      stillOpen: [],
    };
  }

  if (!previous) {
    return {
      previousLabel: "",
      nextLabel: next.label,
      resolved: [],
      stillUnclear: next.analysis.items
        .filter((i) => i.status === "unclear")
        .map((i) =>
          toItemChangeEntry(
            i,
            next.label,
            filterActiveConflicts(next.analysis.conflicts, dismissedConflictIds)
          )
        ),
      added: [],
      removed: [],
      conflicts: [],
      stillOpen: buildOpenItemsList(next.analysis, dismissedConflictIds),
    };
  }

  const prevConflicts = filterActiveConflicts(
    previous.analysis.conflicts,
    dismissedConflictIds
  );
  const nextConflicts = filterActiveConflicts(
    next.analysis.conflicts,
    dismissedConflictIds
  );

  const prevItems = previous.analysis.items;
  const nextItems = next.analysis.items;

  const matchedPrevIndices = new Set<number>();
  const matchedNextIndices = new Set<number>();
  const pairs: Array<{ prev: Item; next: Item }> = [];

  // Pass 1: exact item ID match
  const nextById = new Map<string, number>();
  nextItems.forEach((item, idx) => {
    if (!nextById.has(item.id)) {
      nextById.set(item.id, idx);
    }
  });

  prevItems.forEach((prevItem, pIdx) => {
    const nIdx = nextById.get(prevItem.id);
    if (nIdx !== undefined && !matchedNextIndices.has(nIdx)) {
      matchedPrevIndices.add(pIdx);
      matchedNextIndices.add(nIdx);
      pairs.push({ prev: prevItem, next: nextItems[nIdx] });
    }
  });

  // Pass 2: category + normalizedTitle match (handles recomputed rule/missing IDs)
  const nextByKey = new Map<string, number[]>();
  nextItems.forEach((item, idx) => {
    if (matchedNextIndices.has(idx)) return;
    const key = getItemMatchKey(item);
    const bucket = nextByKey.get(key) ?? [];
    bucket.push(idx);
    nextByKey.set(key, bucket);
  });

  prevItems.forEach((prevItem, pIdx) => {
    if (matchedPrevIndices.has(pIdx)) return;
    const key = getItemMatchKey(prevItem);
    const candidates = nextByKey.get(key);
    if (!candidates || candidates.length === 0) return;
    const nIdx = candidates.find((idx) => !matchedNextIndices.has(idx));
    if (nIdx !== undefined) {
      matchedPrevIndices.add(pIdx);
      matchedNextIndices.add(nIdx);
      pairs.push({ prev: prevItem, next: nextItems[nIdx] });
    }
  });

  const resolved: ResolvedChangeEntry[] = [];
  const stillUnclear: ItemChangeEntry[] = [];
  const added: ItemChangeEntry[] = [];
  const removed: ItemChangeEntry[] = [];

  // Inspect direct pairs
  for (const { prev, next: curr } of pairs) {
    const prevWasConflicted = isItemInConflict(prev, prevConflicts);
    const currIsConflicted = isItemInConflict(curr, nextConflicts);
    const currConfirmed = isEffectiveConfirmed(curr, nextConflicts);

    if (prev.status === "unclear" && curr.status === "unclear") {
      stillUnclear.push(toItemChangeEntry(curr, next.label, nextConflicts));
      continue;
    }

    if (
      (prev.status === "unclear" ||
        prev.status === "missing" ||
        prevWasConflicted) &&
      currConfirmed &&
      !currIsConflicted
    ) {
      resolved.push({
        id: curr.id,
        title: prev.title,
        category: prev.category,
        previousStatus: prevWasConflicted ? "in_conflict" : prev.status,
        resolvedIn: next.label,
        resolvedTitle: curr.title,
        quote: curr.quote,
        start: curr.start,
        end: curr.end,
        source: curr.source,
      });
    }
  }

  // Newly added effective confirmed items (especially from client replies) can resolve unmatched unclear/missing gaps
  const unmatchedNextItems: Array<{ idx: number; item: Item }> = [];
  nextItems.forEach((item, idx) => {
    if (!matchedNextIndices.has(idx)) {
      unmatchedNextItems.push({ idx, item });
    }
  });

  const confirmedNextPool = unmatchedNextItems
    .map((entry) => entry.item)
    .filter((item) => isEffectiveConfirmed(item, nextConflicts));

  // Unmatched previous items
  prevItems.forEach((prevItem, pIdx) => {
    if (matchedPrevIndices.has(pIdx)) return;

    if (prevItem.status === "unclear" || prevItem.status === "missing") {
      // Check if a newly confirmed (non-conflicted) item in next resolved this gap
      const resolver =
        confirmedNextPool.find(
          (c) =>
            c.source === "client-reply" && canConfirmedItemResolveGap(prevItem, c)
        ) ??
        confirmedNextPool.find((c) => canConfirmedItemResolveGap(prevItem, c));

      if (resolver) {
        resolved.push({
          id: `${prevItem.id}->${resolver.id}`,
          title: prevItem.title,
          category: prevItem.category,
          previousStatus: prevItem.status,
          resolvedIn: next.label,
          resolvedTitle: resolver.title,
          quote: resolver.quote,
          start: resolver.start,
          end: resolver.end,
          source: resolver.source,
        });
        return;
      }

      // Responsibility follow-up disappeared when another confirmed reply completed all asset details
      if (
        prevItem.id.startsWith("resp-followup-") &&
        confirmedNextPool.some((c) => c.source === "client-reply")
      ) {
        const anyReply = confirmedNextPool.find(
          (c) => c.source === "client-reply"
        );
        resolved.push({
          id: prevItem.id,
          title: prevItem.title,
          category: prevItem.category,
          previousStatus: prevItem.status,
          resolvedIn: next.label,
          resolvedTitle: anyReply?.title,
          quote: anyReply?.quote,
          start: anyReply?.start,
          end: anyReply?.end,
          source: anyReply?.source,
        });
        return;
      }
    }

    // Otherwise this previous item was genuinely removed
    removed.push(toItemChangeEntry(prevItem, next.label, prevConflicts));
  });

  // Unmatched next items are newly added in this version
  for (const { item } of unmatchedNextItems) {
    added.push(toItemChangeEntry(item, next.label, nextConflicts));
  }

  // Track conflicts that appeared or disappeared
  const conflicts: ConflictChangeEntry[] = [];
  const conflictSignature = (c: Conflict) =>
    `${c.kind}::${c.quotes[0].quote.toLowerCase()}::${c.quotes[1].quote.toLowerCase()}`;

  const prevConflictMap = new Map(
    prevConflicts.map((c) => [conflictSignature(c), c])
  );
  const nextConflictMap = new Map(
    nextConflicts.map((c) => [conflictSignature(c), c])
  );

  for (const c of nextConflicts) {
    if (!prevConflictMap.has(conflictSignature(c))) {
      conflicts.push({
        id: c.id,
        kind: c.kind,
        title: c.title,
        change: "appeared",
        label: next.label,
        quotes: c.quotes,
        question: c.question,
      });
    }
  }

  for (const c of prevConflicts) {
    if (!nextConflictMap.has(conflictSignature(c))) {
      conflicts.push({
        id: c.id,
        kind: c.kind,
        title: c.title,
        change: "disappeared",
        label: next.label,
        quotes: c.quotes,
        question: c.question,
      });
    }
  }

  return {
    previousLabel: previous.label,
    nextLabel: next.label,
    resolved,
    stillUnclear,
    added,
    removed,
    conflicts,
    stillOpen: buildOpenItemsList(next.analysis, dismissedConflictIds),
  };
}

export function buildHistoryChangelog(
  snapshots: VersionSnapshot[],
  dismissedConflictIds?: Set<string>
): SnapshotDiff[] {
  if (snapshots.length <= 1) {
    return [];
  }
  const diffs: SnapshotDiff[] = [];
  for (let i = 1; i < snapshots.length; i += 1) {
    diffs.push(
      diffSnapshots(snapshots[i - 1], snapshots[i], dismissedConflictIds)
    );
  }
  return diffs;
}
