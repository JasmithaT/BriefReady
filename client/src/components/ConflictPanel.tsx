import React from "react";
import { AlertTriangle, X } from "lucide-react";
import type { Conflict, ConflictKind } from "../../../shared/schema.ts";

interface ConflictPanelProps {
  conflicts: Conflict[];
  onDismiss: (id: string) => void;
}

const KIND_LABELS: Record<ConflictKind, string> = {
  quantity: "Quantity conflict",
  deadline: "Deadline conflict",
  budget: "Budget conflict",
  scope: "Scope conflict",
};

export const ConflictPanel: React.FC<ConflictPanelProps> = ({
  conflicts,
  onDismiss,
}) => {
  if (conflicts.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={`Conflicts (${conflicts.length})`}
      className="rounded-xl border border-orange-300 bg-orange-50/70 p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle
            className="h-4 w-4 text-orange-700 shrink-0"
            aria-hidden="true"
          />
          <h3 className="text-sm font-semibold text-orange-950">
            Conflicts ({conflicts.length})
          </h3>
        </div>
        <span className="text-xs font-medium text-orange-800">
          Contradicting client statements
        </span>
      </div>

      <ul className="space-y-3">
        {conflicts.map((conflict) => {
          const [statementA, statementB] = conflict.quotes;
          return (
            <li
              key={conflict.id}
              id={`conflict-card-${conflict.id}`}
              className="rounded-lg border border-orange-200 bg-white p-4 space-y-3 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-orange-800">
                    {KIND_LABELS[conflict.kind]} · Priority 1
                  </p>
                  <p className="text-sm font-semibold text-slate-900">
                    {conflict.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(conflict.id)}
                  aria-label={`Dismiss conflict: ${conflict.title}`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Not a conflict</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                <div className="rounded-md border border-orange-200/80 bg-orange-50/60 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-orange-900 font-semibold">
                    <span>Statement A</span>
                    <span className="font-mono text-[11px] font-normal text-orange-800 tabular-nums">
                      [{statementA.start}..{statementA.end}]
                    </span>
                  </div>
                  <p className="text-slate-900 font-medium">
                    "{statementA.quote}"
                  </p>
                </div>

                <div className="rounded-md border border-orange-200/80 bg-orange-50/60 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-orange-900 font-semibold">
                    <span>Statement B</span>
                    <span className="font-mono text-[11px] font-normal text-orange-800 tabular-nums">
                      [{statementB.start}..{statementB.end}]
                    </span>
                  </div>
                  <p className="text-slate-900 font-medium">
                    "{statementB.quote}"
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900">
                  Question to ask:{" "}
                </span>
                {conflict.question}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
