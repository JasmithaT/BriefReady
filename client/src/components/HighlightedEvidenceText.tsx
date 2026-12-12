import React from "react";
import type { Item } from "../../../shared/schema.ts";

interface HighlightedEvidenceTextProps {
  text: string;
  items: Item[];
  sourceFilter?: "initial" | "client-reply";
  selectedItemId: string | null;
  onSelectItem: (id: string) => void;
}

interface TextSegment {
  text: string;
  item?: Item;
}

function buildSegments(text: string, items: Item[]): TextSegment[] {
  const positioned = items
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

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const item of positioned) {
    const start = item.start ?? 0;
    const end = item.end ?? 0;
    if (start < cursor) {
      // Skip overlapping nested span so every character renders exactly once
      continue;
    }
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start) });
    }
    segments.push({ text: text.slice(start, end), item });
    cursor = end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }

  return segments;
}

export const HighlightedEvidenceText: React.FC<HighlightedEvidenceTextProps> = ({
  text,
  items,
  sourceFilter = "initial",
  selectedItemId,
  onSelectItem,
}) => {
  const scopedItems = items.filter((item) =>
    sourceFilter === "client-reply"
      ? item.source === "client-reply"
      : item.source !== "client-reply"
  );

  const segments = buildSegments(text, scopedItems);

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-[14px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
      {segments.map((segment, index) => {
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
