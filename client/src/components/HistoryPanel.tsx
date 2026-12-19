import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitCommitHorizontal,
  MinusCircle,
  PlusCircle,
} from "lucide-react";
import { CATEGORY_LABELS } from "../utils/briefFormatter.ts";
import {
  diffSnapshots,
  getSnapshotCounts,
  type VersionSnapshot,
} from "../utils/versionHistory.ts";

interface HistoryPanelProps {
  snapshots: VersionSnapshot[];
  dismissedConflictIds?: Set<string>;
  lang?: string;
}

function formatSnapshotTime(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  snapshots,
  dismissedConflictIds,
  lang,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(() =>
    Math.max(0, snapshots.length - 1)
  );

  // Default to latest snapshot whenever a new reply arrives
  useEffect(() => {
    setSelectedIndex(Math.max(0, snapshots.length - 1));
  }, [snapshots.length]);

  if (snapshots.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">
          No version snapshots yet
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Analyze a client request to create the initial snapshot, then paste a
          client reply to track changes over time.
        </p>
      </div>
    );
  }

  const safeIndex = Math.min(selectedIndex, snapshots.length - 1);
  const selectedSnapshot = snapshots[safeIndex];
  const previousSnapshot = safeIndex > 0 ? snapshots[safeIndex - 1] : null;
  const counts = getSnapshotCounts(
    selectedSnapshot.analysis,
    dismissedConflictIds
  );
  const diff = previousSnapshot
    ? diffSnapshots(
        previousSnapshot,
        selectedSnapshot,
        dismissedConflictIds
      )
    : null;

  return (
    <section aria-label="Brief version history" className="space-y-5">
      {/* Helpful notice before any client reply */}
      {snapshots.length === 1 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-700 leading-relaxed">
          <span className="font-semibold text-slate-900">
            Waiting for first client reply:
          </span>{" "}
          Paste the client&apos;s reply in the panel on the left to start a
          version history. BriefReady records a read-only snapshot in memory
          each time a reply is incorporated.
        </div>
      )}

      {/* Chronological Snapshot Selector */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Session Versions ({snapshots.length})
          </h3>
          <span className="text-xs text-slate-500">
            Read-only · In-memory only
          </span>
        </div>

        <ol className="space-y-2">
          {snapshots.map((snap, idx) => {
            const snapCounts = getSnapshotCounts(
              snap.analysis,
              dismissedConflictIds
            );
            const isSelected = idx === safeIndex;

            return (
              <li key={snap.id}>
                <button
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  aria-current={isSelected ? "step" : undefined}
                  className={`w-full text-left rounded-lg border px-3.5 py-2.5 transition-colors ${
                    isSelected
                      ? "border-blue-700 bg-blue-50/50"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <GitCommitHorizontal
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? "text-blue-700" : "text-slate-400"
                        }`}
                        aria-hidden="true"
                      />
                      <span>{snap.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{formatSnapshotTime(snap.timestamp)}</span>
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums">
                    <span className="text-emerald-700 font-medium">
                      {snapCounts.confirmed} Confirmed
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-amber-700 font-medium">
                      {snapCounts.unclear} Unclear
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-red-700 font-medium">
                      {snapCounts.missing} Missing
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-orange-800 font-medium">
                      {snapCounts.inConflict} In conflict
                    </span>
                  </div>

                  {snap.replyText.trim().length > 0 && (
                    <p
                      lang={lang}
                      className="mt-1.5 text-xs text-slate-600 line-clamp-2 break-words"
                    >
                      Reply: &ldquo;{snap.replyText.trim()}&rdquo;
                    </p>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Selected Version Details & Diff */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {selectedSnapshot.label}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {counts.confirmed} Confirmed · {counts.unclear} Unclear ·{" "}
              {counts.missing} Missing · {counts.inConflict} In conflict
              {counts.conflictCount > 0 && counts.inConflict === 0
                ? ` (${counts.conflictCount} ${counts.conflictCount === 1 ? "conflict" : "conflicts"})`
                : ""}
            </p>
          </div>
          {previousSnapshot && (
            <span className="text-xs font-medium text-slate-600">
              Changes vs {previousSnapshot.label}
            </span>
          )}
        </div>

        {!diff ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              This is the initial baseline snapshot created from the original
              client request before any replies.
              {snapshots.length > 1
                ? " Select a reply version above to inspect what changed."
                : ""}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Resolved */}
            <div className="space-y-2">
              <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resolved ({diff.resolved.length})</span>
              </h4>
              {diff.resolved.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No previously open items were resolved in{" "}
                  {selectedSnapshot.label}.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {diff.resolved.map((entry) => (
                    <li
                      key={entry.id}
                      className="p-3 text-xs space-y-1 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 break-words">
                          {entry.title}
                        </span>
                        <span className="text-emerald-700 font-medium shrink-0">
                          {entry.previousStatus === "in_conflict"
                            ? "In conflict"
                            : entry.previousStatus === "unclear"
                              ? "Unclear"
                              : "Missing"}{" "}
                          → Confirmed in {entry.resolvedIn}
                        </span>
                      </div>
                      {entry.resolvedTitle &&
                        entry.resolvedTitle !== entry.title && (
                          <p className="text-slate-600 break-words">
                            Confirmed as: {entry.resolvedTitle}
                          </p>
                        )}
                      {entry.quote && (
                        <blockquote
                          lang={lang}
                          className="rounded bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-slate-700 break-words"
                        >
                          {typeof entry.start === "number" &&
                            typeof entry.end === "number" && (
                              <span className="font-mono text-[11px] text-slate-400 mr-1.5 tabular-nums">
                                [{entry.start}..{entry.end}]
                              </span>
                            )}
                          <span className="italic">&ldquo;{entry.quote}&rdquo;</span>
                        </blockquote>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* New */}
            <div className="space-y-2">
              <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  New in {selectedSnapshot.label} ({diff.added.length})
                </span>
              </h4>
              {diff.added.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No new items added in {selectedSnapshot.label}.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {diff.added.map((entry) => (
                    <li
                      key={entry.id}
                      className="p-3 text-xs space-y-1 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 break-words">
                          {entry.title}
                        </span>
                        <span
                          className={`font-medium shrink-0 ${
                            entry.inConflict
                              ? "text-orange-800"
                              : entry.status === "confirmed"
                                ? "text-emerald-700"
                                : entry.status === "unclear"
                                  ? "text-amber-700"
                                  : "text-red-700"
                          }`}
                        >
                          {entry.inConflict
                            ? `In conflict (${entry.label})`
                            : `${entry.status === "confirmed" ? "Confirmed" : entry.status === "unclear" ? "Unclear" : "Missing"} in ${entry.label}`}
                        </span>
                      </div>
                      <p className="text-slate-500">
                        {CATEGORY_LABELS[entry.category]}
                      </p>
                      {entry.quote && (
                        <blockquote
                          lang={lang}
                          className="rounded bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-slate-700 break-words"
                        >
                          {typeof entry.start === "number" &&
                            typeof entry.end === "number" && (
                              <span className="font-mono text-[11px] text-slate-400 mr-1.5 tabular-nums">
                                [{entry.start}..{entry.end}]
                              </span>
                            )}
                          <span className="italic">&ldquo;{entry.quote}&rdquo;</span>
                        </blockquote>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Still unclear */}
            <div className="space-y-2">
              <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Still unclear ({diff.stillUnclear.length})</span>
              </h4>
              {diff.stillUnclear.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No carried-over unclear items remain.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {diff.stillUnclear.map((entry) => (
                    <li
                      key={entry.id}
                      className="p-3 text-xs space-y-1 min-w-0"
                    >
                      <span className="font-medium text-slate-900 break-words block">
                        {entry.title}
                      </span>
                      {entry.quote && (
                        <p
                          lang={lang}
                          className="text-slate-600 italic break-words"
                        >
                          &ldquo;{entry.quote}&rdquo;
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Removed */}
            {diff.removed.length > 0 && (
              <div className="space-y-2">
                <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Removed in {selectedSnapshot.label} ({diff.removed.length})
                  </span>
                </h4>
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {diff.removed.map((entry) => (
                    <li
                      key={entry.id}
                      className="p-3 text-xs flex flex-wrap items-center justify-between gap-2 min-w-0"
                    >
                      <span className="text-slate-800 break-words">
                        {entry.title}
                      </span>
                      <span className="text-slate-500 shrink-0">
                        Removed in {entry.label}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Conflicts appeared / disappeared */}
            {diff.conflicts.length > 0 && (
              <div className="space-y-2">
                <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-800">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Conflicts changed ({diff.conflicts.length})</span>
                </h4>
                <ul className="divide-y divide-orange-200 rounded-lg border border-orange-200 bg-orange-50/40">
                  {diff.conflicts.map((entry) => (
                    <li
                      key={`${entry.id}-${entry.change}`}
                      className="p-3 text-xs space-y-1 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 break-words">
                          {entry.title}
                        </span>
                        <span className="font-medium text-orange-800 shrink-0">
                          {entry.change === "appeared"
                            ? `Appeared in ${entry.label}`
                            : `Cleared in ${entry.label}`}
                        </span>
                      </div>
                      <p lang={lang} className="text-slate-700 break-words">
                        &ldquo;{entry.quotes[0].quote}&rdquo; vs &ldquo;
                        {entry.quotes[1].quote}&rdquo;
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Still open summary */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-800">
                Still open after {selectedSnapshot.label} (
                {diff.stillOpen.length})
              </h4>
              {diff.stillOpen.length === 0 ? (
                <p className="text-xs font-medium text-emerald-700">
                  No open gaps or unresolved conflicts remain.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50/50">
                  {diff.stillOpen.map((open) => (
                    <li
                      key={`${open.kind}-${open.id}`}
                      className="px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 min-w-0"
                    >
                      <span className="text-slate-800 font-medium break-words">
                        {open.title}
                      </span>
                      <span
                        className={`font-medium shrink-0 ${
                          open.kind === "conflict"
                            ? "text-orange-800"
                            : open.kind === "unclear"
                              ? "text-amber-700"
                              : "text-red-700"
                        }`}
                      >
                        {open.kind === "conflict"
                          ? "In conflict"
                          : open.kind === "unclear"
                            ? "Unclear"
                            : "Missing"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
