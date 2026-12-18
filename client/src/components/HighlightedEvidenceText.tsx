import React from "react";
import type { Conflict, Item } from "../../../shared/schema.ts";

interface HighlightedEvidenceTextProps {
  text: string;
  items: Item[];
  conflicts?: Conflict[];
  sourceFilter?: "initial" | "client-reply";
  selectedItemId: string | null;
  onSelectItem: (id: string) => void;
  onSelectConflict?: (conflictId: string) => void;
  lang?: string;
}

export interface TextSegment {
  text: string;
  start: number;
  end: number;
  item?: Item;
  conflict?: Conflict;
}

interface PlacedSpan {
  start: number;
  end: number;
  item?: Item;
  conflict?: Conflict;
}

export function buildSegments(
  text: string,
  items: Item[],
  conflicts: Conflict[] = []
): TextSegment[] {
  const conflictSpans = conflicts
    .flatMap((conflict) =>
      conflict.quotes.map((q) => ({
        start: q.start,
        end: q.end,
        conflict,
      }))
    )
    .filter(
      (span) =>
        typeof span.start === "number" &&
        typeof span.end === "number" &&
        span.start >= 0 &&
        span.end > span.start &&
        span.end <= text.length
    )
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const placed: PlacedSpan[] = [];
  const overlapsPlaced = (start: number, end: number) =>
    placed.some((p) => start < p.end && end > p.start);

  for (const span of conflictSpans) {
    if (!overlapsPlaced(span.start, span.end)) {
      placed.push(span);
    }
  }

  const itemSpans = items
    .filter(
      (item) =>
        (item.status === "confirmed" || item.status === "unclear") &&
        typeof item.start === "number" &&
        typeof item.end === "number" &&
        item.start >= 0 &&
        item.end > item.start &&
        item.end <= text.length
    )
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0) || (b.end ?? 0) - (a.end ?? 0));

  for (const item of itemSpans) {
    const start = item.start ?? 0;
    const end = item.end ?? 0;
    if (!overlapsPlaced(start, end)) {
      placed.push({ start, end, item });
    }
  }

  placed.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const span of placed) {
    if (span.start < cursor) {
      continue;
    }
    if (span.start > cursor) {
      segments.push({
        text: text.slice(cursor, span.start),
        start: cursor,
        end: span.start,
      });
    }
    segments.push({
      text: text.slice(span.start, span.end),
      start: span.start,
      end: span.end,
      item: span.item,
      conflict: span.conflict,
    });
    cursor = span.end;
  }

  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      start: cursor,
      end: text.length,
    });
  }

  return segments;
}

export const HighlightedEvidenceText: React.FC<HighlightedEvidenceTextProps> = ({
  text,
  items,
  conflicts = [],
  sourceFilter = "initial",
  selectedItemId,
  onSelectItem,
  onSelectConflict,
  lang,
}) => {
  const scopedItems = items.filter((item) =>
    sourceFilter === "client-reply"
      ? item.source === "client-reply"
      : item.source !== "client-reply"
  );

  const segments = buildSegments(
    text,
    scopedItems,
    sourceFilter === "initial" ? conflicts : []
  );

  return (
    <div
      lang={lang}
      className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-[14px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words"
    >
      {segments.map((segment, index) => {
        if (segment.conflict) {
          return (
            <button
              key={`conflict-${segment.conflict.id}-${segment.start}`}
              type="button"
              onClick={() => onSelectConflict?.(segment.conflict!.id)}
              title={`Conflicting statement: ${segment.conflict.title}`}
              className="inline rounded px-1 py-0.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 bg-orange-100/80 text-orange-950 underline decoration-orange-600/70 decoration-2 underline-offset-2 hover:bg-orange-200/80"
            >
              {segment.text}
            </button>
          );
        }

        if (!segment.item) {
          return <React.Fragment key={index}>{segment.text}</React.Fragment>;
        }

        const isConfirmed = segment.item.status === "confirmed";
        const isSelected = selectedItemId === segment.item.id;

        return (
          <button
            key={segment.item.id}
            type="button"
            onClick={() => onSelectItem(segment.item!.id)}
            title={`${isConfirmed ? "Confirmed" : "Unclear"}: ${segment.item.title}`}
            className={`inline rounded px-1 py-0.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
              isConfirmed
                ? isSelected
                  ? "bg-emerald-200/90 text-emerald-950 ring-1 ring-emerald-700"
                  : "bg-emerald-100/80 text-emerald-950 underline decoration-emerald-600/60 decoration-2 underline-offset-2 hover:bg-emerald-200/80"
                : isSelected
                  ? "bg-amber-200/90 text-amber-950 ring-1 ring-amber-700"
                  : "bg-amber-100/80 text-amber-950 underline decoration-amber-600/70 decoration-wavy underline-offset-2 hover:bg-amber-200/80"
            }`}
          >
            {segment.text}
          </button>
        );
      })}
    </div>
  );
};
