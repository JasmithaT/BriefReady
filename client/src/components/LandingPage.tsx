import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleHelp,
  ClipboardCheck,
  Eye,
  FileSearch,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

interface LandingPageProps {
  onStartReview: () => void;
  onTrySample: () => void;
  aiConfigured?: boolean | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onStartReview,
  onTrySample,
}) => {
  return (
    <div className="bg-[#F8FAFC] text-[#0F172A]">
      {/* Hero Section */}
      <section
        id="hero-section"
        aria-labelledby="hero-heading"
        className="mx-auto max-w-[1360px] px-4 sm:px-6 pt-12 pb-16 lg:pt-16 lg:pb-24"
      >
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold tracking-wide text-blue-800">
              Evidence-first project scoping for freelancers and studios
            </p>

            <h1
              id="hero-heading"
              className="font-display text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-slate-900 leading-[1.12] text-balance"
            >
              Turn Vague Project Requests Into Clear, Honest Briefs.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600">
              Paste one messy client email or DM. BriefReady separates what is
              confirmed from vague wording and missing decisions, quotes the
              client verbatim as proof, and prepares an editable brief,
              deliverables checklist, and prioritised questions—without inventing
              a single detail.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartReview}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-800 px-5 py-3 text-sm font-medium text-white shadow-sm hover:bg-blue-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800 whitespace-nowrap shrink-0"
              >
                <span>Start Your Free Review</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onTrySample}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Load Sample Inquiry</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-xs text-slate-500">
              <span>No account required</span>
              <span aria-hidden="true">·</span>
              <span>Verbatim quote verification</span>
              <span aria-hidden="true">·</span>
              <span>In-memory privacy</span>
            </div>
          </div>

          {/* Interactive Example Preview Card (Visual Illustration of Core Engine) */}
          <div className="lg:col-span-6">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3.5 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-800">
                  Live Verification Preview
                </span>
                <span className="text-xs text-slate-500">
                  Client inquiry to brief
                </span>
              </div>

              <div className="p-5 space-y-5">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-700">
                  "We need a{" "}
                  <mark className="rounded bg-amber-100 px-1 py-0.5 text-amber-950 underline decoration-amber-600/70 decoration-wavy underline-offset-2">
                    modern
                  </mark>{" "}
                  <mark className="rounded bg-emerald-100 px-1 py-0.5 text-emerald-950 underline decoration-emerald-600/60 underline-offset-2">
                    5-page website
                  </mark>{" "}
                  with{" "}
                  <mark className="rounded bg-emerald-100 px-1 py-0.5 text-emerald-950 underline decoration-emerald-600/60 underline-offset-2">
                    online booking
                  </mark>{" "}
                  <mark className="rounded bg-amber-100 px-1 py-0.5 text-amber-950 underline decoration-amber-600/70 decoration-wavy underline-offset-2">
                    quickly
                  </mark>
                  .{" "}
                  <mark className="rounded bg-emerald-100 px-1 py-0.5 text-emerald-950 underline decoration-emerald-600/60 underline-offset-2">
                    I will send the photos
                  </mark>
                  ."
                </div>

                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  <div className="flex items-start gap-3 px-4 py-3">
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-700 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        Confirmed · Deliverable & Feature
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        5-page website, online booking — backed by verbatim
                        client quotes
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 px-4 py-3">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-700 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        Unclear · Needs Clarification
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        "modern", "quickly", plus photo format, quantity, and
                        delivery date
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 px-4 py-3">
                    <CircleHelp
                      className="h-4 w-4 text-red-700 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        Missing · Marked "To be confirmed"
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Budget range, target launch date, revision rounds, and
                        copy ownership
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="border-t border-slate-200 bg-white py-16 lg:py-20"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold tracking-wide text-blue-800">
              How It Works
            </p>
            <h2
              id="how-it-works-heading"
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance"
            >
              Three verification steps between a vague email and a firm quote
            </h2>
            <p className="text-[15px] leading-relaxed text-slate-600">
              Every claim in your draft brief is checked against exact words in
              the client message. Anything unstated stays literally marked "To
              be confirmed".
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Step 1: Verify Requirements */}
            <div
              id="verify-requirements"
              className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-blue-800 tabular-nums">
                  01
                </span>
                <FileSearch
                  className="h-5 w-5 text-slate-700"
                  aria-hidden="true"
                />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Verify Requirements
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Automatically separates explicit deliverables, budgets, firm
                dates, and existing project context from subjective adjectives
                like "modern", "simple", or "affordable"—attaching exact
                character-range quotes to every verified statement.
              </p>
              <ul className="space-y-1.5 pt-2 border-t border-slate-200 text-xs text-slate-700">
                <li>
                  · Distinguishes requested deliverables from reference sites
                </li>
                <li>· Merges repeated mentions and overlapping features</li>
                <li>· Rejects unquoted AI claims automatically</li>
              </ul>
            </div>

            {/* Step 2: Identify Missing Details */}
            <div
              id="identify-missing"
              className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-blue-800 tabular-nums">
                  02
                </span>
                <ClipboardCheck
                  className="h-5 w-5 text-slate-700"
                  aria-hidden="true"
                />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Identify Missing Details
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Audits the inquiry against dedicated checklists for websites,
                apps, design, content, and video projects—surfacing missing
                scope, tentative timelines, and unclear asset ownership before
                you commit to a price.
              </p>
              <ul className="space-y-1.5 pt-2 border-t border-slate-200 text-xs text-slate-700">
                <li>· Flags unstated asset ownership (photos, copy, footage)</li>
                <li>· Preserves tentative dates for confirmation</li>
                <li>· Builds an interactive checklist from confirmed scope</li>
              </ul>
            </div>

            {/* Step 3: Generate Client Questions */}
            <div
              id="generate-client-questions"
              className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-blue-800 tabular-nums">
                  03
                </span>
                <MessageSquareText
                  className="h-5 w-5 text-slate-700"
                  aria-hidden="true"
                />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Generate Client Questions
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Cross-checks every question against the original request so you
                never ask what the client already answered, combines duplicates,
                and organizes follow-ups into P1, P2, and P3 ready to copy or
                update when the client replies.
              </p>
              <ul className="space-y-1.5 pt-2 border-t border-slate-200 text-xs text-slate-700">
                <li>· Asks only missing format, quantity, or delivery date</li>
                <li>· Edit or copy single questions or the full message</li>
                <li>· Paste client replies to promote verified facts</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section
        id="about-section"
        aria-labelledby="about-heading"
        className="border-t border-slate-200 bg-[#F8FAFC] py-16 lg:py-20"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-semibold tracking-wide text-blue-800">
                About BriefReady
              </p>
              <h2
                id="about-heading"
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance"
              >
                Built to eliminate scope creep before the kickoff call
              </h2>
              <p className="text-[15px] leading-relaxed text-slate-600">
                Most freelance disputes start with a polite misunderstanding:
                a client asks for something "simple and clean," and the brief
                silently fills in the blanks. BriefReady takes the opposite
                stance—every brief section and checklist item requires explicit
                written evidence.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onStartReview}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
                >
                  <span>Open Brief Workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <ShieldCheck
                  className="h-5 w-5 text-blue-800"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-slate-900">
                  Deterministic Rules + Quote Guard
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Works immediately with zero setup using curated domain rules
                  and checks every confirmed or unclear claim against exact
                  character substrings in the client message.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <Eye className="h-5 w-5 text-blue-800" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Original Wording Preserved
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Editing brief sections or incorporating client replies never
                  overwrites the original client text or alters its quote
                  evidence map.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <Sparkles
                  className="h-5 w-5 text-blue-800"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-slate-900">
                  Confirmed-Only Deliverables
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Unconfirmed items cannot enter the deliverables checklist.
                  Unresolved brief sections explicitly say "To be confirmed"
                  until answered.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <MessageSquareText
                  className="h-5 w-5 text-blue-800"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-semibold text-slate-900">
                  Reply Loop Ready
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Paste follow-up answers from your client to promote supported
                  facts to confirmed, keep vague answers flagged as unclear, and
                  update open questions in place.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
