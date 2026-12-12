import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Loader2,
  Menu,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { deduplicateClientQuestions } from "../../shared/questionDeduplicator.ts";
import type { Analysis, Item, ProjectType } from "../../shared/schema.ts";
import { ClientReplyPanel } from "./components/ClientReplyPanel.tsx";
import { DraftBriefPanel } from "./components/DraftBriefPanel.tsx";
import { EvidencePanel } from "./components/EvidencePanel.tsx";
import { HighlightedEvidenceText } from "./components/HighlightedEvidenceText.tsx";
import { LandingPage } from "./components/LandingPage.tsx";
import { QuestionsPanel } from "./components/QuestionsPanel.tsx";
import {
  buildEditableBriefFields,
  formatEditableBriefMarkdown,
  PROJECT_TYPE_LABELS,
  SAMPLE_REQUESTS,
} from "./utils/briefFormatter.ts";

type ActiveTab = "evidence" | "brief" | "questions";
type AppView = "landing" | "workspace";

const PROJECT_TYPES: Array<{ value: "" | ProjectType; label: string }> = [
  { value: "", label: "Auto-detect" },
  { value: "website", label: "Website" },
  { value: "app", label: "App" },
  { value: "design", label: "Design" },
  { value: "content", label: "Content" },
  { value: "video", label: "Video" },
  { value: "other", label: "Other" },
];

export default function App() {
  const [view, setView] = useState<AppView>("landing");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);

  const [requestText, setRequestText] = useState("");
  const [pastedRequestText, setPastedRequestText] = useState("");
  const [analyzedText, setAnalyzedText] = useState("");
  const [projectTypeOverride, setProjectTypeOverride] = useState<"" | ProjectType>("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("evidence");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [showHighlightView, setShowHighlightView] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [lastReplyText, setLastReplyText] = useState<string | null>(null);
  const [copiedTopBrief, setCopiedTopBrief] = useState(false);
  const latestBriefMarkdownRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { aiConfigured?: boolean } | null) => {
        if (active && data && typeof data.aiConfigured === "boolean") {
          setAiConfigured(data.aiConfigured);
        }
      })
      .catch(() => {
        // Ignore transient health check failures
      });
    return () => {
      active = false;
    };
  }, []);

  const parseApiJson = async <T,>(res: Response, fallbackMsg: string): Promise<T> => {
    const rawText = await res.text();
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error(
        "BriefReady API is starting up or unreachable (received HTML instead of JSON). Please refresh or retry in a moment."
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error(fallbackMsg);
    }
    if (!res.ok) {
      const errObj = parsed as { error?: string };
      throw new Error(errObj?.error || fallbackMsg);
    }
    return parsed as T;
  };

  const runAnalyze = async (
    textToAnalyze: string,
    override?: "" | ProjectType
  ) => {
    const trimmed = textToAnalyze.trim();
    if (trimmed.length < 5) {
      setAnalyzeError("Please paste at least 5 characters from the client request.");
      return;
    }
    if (trimmed.length > 4000) {
      setAnalyzeError("Client request must not exceed 4,000 characters.");
      return;
    }

    setIsAnalyzing(true);
    setAnalyzeError(null);
    setUpdateError(null);

    try {
      const payload: { text: string; projectType?: ProjectType } = {
        text: trimmed,
      };
      if (override) {
        payload.projectType = override;
      }

      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await parseApiJson<Analysis>(
        res,
        "Unable to analyze the request."
      );

      setAnalysis(data);
      setPastedRequestText(textToAnalyze);
      setAnalyzedText(trimmed);
      latestBriefMarkdownRef.current = null;
      setLastReplyText(null);
      setSelectedItemId(null);
      setShowHighlightView(true);
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAnalyze(requestText, projectTypeOverride);
  };

  const handleProjectTypeChange = async (nextType: "" | ProjectType) => {
    setProjectTypeOverride(nextType);
    if (analysis && analyzedText) {
      await runAnalyze(analyzedText, nextType);
    }
  };

  const handleUpdateWithReply = async (replyText: string) => {
    if (!analysis || !analyzedText) return;
    setIsUpdating(true);
    setUpdateError(null);

    try {
      const res = await fetch("/api/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalText: analyzedText,
          replyText,
          existingAnalysis: analysis,
        }),
      });

      const data = await parseApiJson<Analysis>(
        res,
        "Unable to incorporate client reply."
      );

      setAnalysis(data);
      latestBriefMarkdownRef.current = null;
      setLastReplyText(replyText);
      setSelectedItemId(null);
    } catch (err) {
      setUpdateError(
        err instanceof Error ? err.message : "Failed to update brief."
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleUpdateItem = (id: string, patch: Partial<Item>) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      };
    });
  };

  const handleDeleteItem = (id: string) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.filter((item) => item.id !== id),
      };
    });
    if (selectedItemId === id) {
      setSelectedItemId(null);
    }
  };

  const handleLoadSample = (sampleText: string) => {
    setRequestText(sampleText);
    setProjectTypeOverride("");
    setAnalyzeError(null);
  };

  const handleReset = () => {
    setRequestText("");
    setPastedRequestText("");
    setAnalyzedText("");
    setProjectTypeOverride("");
    setAnalysis(null);
    latestBriefMarkdownRef.current = null;
    setLastReplyText(null);
    setSelectedItemId(null);
    setAnalyzeError(null);
    setUpdateError(null);
  };

  const navigateToLandingSection = (sectionId: string) => {
    setView("landing");
    setMobileMenuOpen(false);
    requestAnimationFrame(() => {
      if (sectionId === "hero-section") {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      document
        .getElementById(sectionId)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const startFreeReview = () => {
    setView("workspace");
    setMobileMenuOpen(false);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      const textarea = document.getElementById(
        "client-request-input"
      ) as HTMLTextAreaElement | null;
      textarea?.focus();
    });
  };

  const trySampleFromLanding = async () => {
    const firstSample = SAMPLE_REQUESTS[0];
    setView("workspace");
    setMobileMenuOpen(false);
    handleLoadSample(firstSample.text);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    await runAnalyze(firstSample.text, "");
  };

  const handleGoToRequest = () => {
    setView("workspace");
    setMobileMenuOpen(false);
    requestAnimationFrame(() => {
      const intakeEl = document.getElementById("intake");
      intakeEl?.scrollIntoView({ behavior: "smooth", block: "start" });
      const textarea = document.getElementById(
        "client-request-input"
      ) as HTMLTextAreaElement | null;
      textarea?.focus();
    });
  };

  const handleNavTab = (tab: ActiveTab) => {
    setView("workspace");
    setActiveTab(tab);
    setMobileMenuOpen(false);
    requestAnimationFrame(() => {
      const workspaceEl = document.getElementById("workspace-output");
      workspaceEl?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleCopyFullBriefTop = async () => {
    if (!analysis) {
      const firstSample = SAMPLE_REQUESTS[0];
      handleLoadSample(firstSample.text);
      await runAnalyze(firstSample.text, "");
      return;
    }
    const markdown =
      latestBriefMarkdownRef.current ??
      formatEditableBriefMarkdown(
        analysis,
        buildEditableBriefFields(analysis),
        [],
        pastedRequestText || analyzedText
      );
    await navigator.clipboard.writeText(markdown);
    setCopiedTopBrief(true);
    setTimeout(() => setCopiedTopBrief(false), 1800);
  };

  const confirmedCount =
    analysis?.items.filter((i) => i.status === "confirmed").length ?? 0;
  const unclearCount =
    analysis?.items.filter((i) => i.status === "unclear").length ?? 0;
  const missingCount =
    analysis?.items.filter((i) => i.status === "missing").length ?? 0;
  const clientQuestionCount = analysis
    ? deduplicateClientQuestions(analysis.items, analysis.projectType).length
    : 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 py-3.5">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateToLandingSection("hero-section")}
            className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-800 transition-colors"
          >
            <ShieldCheck className="h-5 w-5 text-blue-800 shrink-0" aria-hidden="true" />
            <span>BriefReady</span>
          </button>

          {/* Zone 2: Primary Navigation */}
          {view === "landing" ? (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            >
              <button
                type="button"
                onClick={() => navigateToLandingSection("hero-section")}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => navigateToLandingSection("how-it-works")}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => navigateToLandingSection("about-section")}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                About
              </button>
            </nav>
          ) : (
            <nav
              aria-label="Workspace sections"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            >
              <button
                type="button"
                onClick={() => navigateToLandingSection("hero-section")}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Home
              </button>
              <button
                type="button"
                onClick={handleGoToRequest}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Request
              </button>
              <button
                type="button"
                onClick={() => handleNavTab("evidence")}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "evidence"
                    ? "text-slate-900 underline underline-offset-4"
                    : ""
                }`}
              >
                Evidence
              </button>
              <button
                type="button"
                onClick={() => handleNavTab("brief")}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "brief"
                    ? "text-slate-900 underline underline-offset-4"
                    : ""
                }`}
              >
                Draft Brief
              </button>
              <button
                type="button"
                onClick={() => handleNavTab("questions")}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "questions"
                    ? "text-slate-900 underline underline-offset-4"
                    : ""
                }`}
              >
                Questions
              </button>
            </nav>
          )}

          {/* Zone 3: Primary Action + Mobile Menu Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            {view === "landing" ? (
              <button
                type="button"
                onClick={startFreeReview}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Start Your Free Review</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={handleCopyFullBriefTop}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {analysis ? (
                  copiedTopBrief ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Brief Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Brief</span>
                    </>
                  )
                ) : isAnalyzing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <span>Try Sample Request</span>
                )}
              </button>
            )}

            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1 text-sm font-medium text-slate-700"
          >
            <button
              type="button"
              onClick={() => navigateToLandingSection("hero-section")}
              className="block w-full text-left rounded-md px-3 py-2 hover:bg-slate-50"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateToLandingSection("how-it-works")}
              className="block w-full text-left rounded-md px-3 py-2 hover:bg-slate-50"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => navigateToLandingSection("about-section")}
              className="block w-full text-left rounded-md px-3 py-2 hover:bg-slate-50"
            >
              About
            </button>
            {view === "workspace" && (
              <div className="pt-2 mt-2 border-t border-slate-200 space-y-1">
                <button
                  type="button"
                  onClick={handleGoToRequest}
                  className="block w-full text-left rounded-md px-3 py-2 hover:bg-slate-50"
                >
                  Request
                </button>
                <button
                  type="button"
                  onClick={() => handleNavTab("evidence")}
                  className="block w-full text-left rounded-md px-3 py-2 hover:bg-slate-50"
                >
                  Evidence
                </button>
                <button
                  type="button"
                  onClick={() => handleNavTab("brief")}
                  className="block w-full text-left rounded-md px-3 py-2 hover:bg-slate-50"
                >
                  Draft Brief
                </button>
                <button
                  type="button"
                  onClick={() => handleNavTab("questions")}
                  className="block w-full text-left rounded-md px-3 py-2 hover:bg-slate-50"
                >
                  Questions
                </button>
              </div>
            )}
          </nav>
        )}
      </header>

      {view === "landing" ? (
        <main className="flex-1">
          <LandingPage
            onStartReview={startFreeReview}
            onTrySample={trySampleFromLanding}
            aiConfigured={aiConfigured}
          />
        </main>
      ) : (
        <main id="top" className="flex-1 mx-auto w-full max-w-[1360px] px-4 sm:px-6 py-8">
            {/* Editorial Header */}
            <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <button
                  type="button"
                  onClick={() => navigateToLandingSection("hero-section")}
                  className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to Overview</span>
                </button>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                  Turn vague client messages into verified project briefs
                </h1>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
                  Paste one raw email or chat message. BriefReady separates confirmed facts from vague wording and missing decisions, quotes the client verbatim, and prepares your follow-up questions without assuming anything.
                </p>
              </div>
            </div>

            {/* Two-Column Workbench */}
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
              {/* Left Column: Request Intake & Evidence Highlighting */}
              <div id="intake" className="lg:col-span-5 min-w-0 space-y-5">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Client Project Request
                    </h2>
                    {analysis && (
                      <button
                        type="button"
                        onClick={handleReset}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>

                  {/* Sample Presets */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-500 mr-1">Samples:</span>
                    {SAMPLE_REQUESTS.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => handleLoadSample(sample.text)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleAnalyzeSubmit} className="space-y-4">
                    <div>
                      <label htmlFor="client-request-input" className="sr-only">
                        Paste client email or chat message
                      </label>
                      <textarea
                        id="client-request-input"
                        value={requestText}
                        onChange={(e) => setRequestText(e.target.value)}
                        rows={8}
                        maxLength={4000}
                        placeholder="Paste one client email, DM, or inquiry here (5 to 4,000 characters)..."
                        className="w-full rounded-lg border border-slate-300 bg-slate-50/50 p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
                      />
                      <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                        <span>In-memory only · nothing saved on server</span>
                        <span>{requestText.length} / 4000</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div className="min-w-[170px] flex-1">
                        <label
                          htmlFor="project-type-select"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Project Type
                        </label>
                        <select
                          id="project-type-select"
                          value={projectTypeOverride}
                          onChange={(e) =>
                            handleProjectTypeChange(
                              e.target.value as "" | ProjectType
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                        >
                          {PROJECT_TYPES.map((opt) => (
                            <option key={opt.value || "auto"} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="submit"
                        disabled={isAnalyzing}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                      >
                        {isAnalyzing ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Analyzing...</span>
                          </>
                        ) : (
                          <span>{analysis ? "Re-analyze Request" : "Analyze Request"}</span>
                        )}
                      </button>
                    </div>

                    {analyzeError && (
                      <p className="text-xs font-medium text-red-700" role="alert">
                        {analyzeError}
                      </p>
                    )}
                  </form>

                  {analysis && analyzedText && (
                    <div className="pt-4 border-t border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-slate-700">
                          Original Request Quote Evidence Map
                        </h3>
                        <button
                          type="button"
                          onClick={() => setShowHighlightView((v) => !v)}
                          className="text-xs font-medium text-blue-800 hover:underline whitespace-nowrap shrink-0"
                        >
                          {showHighlightView ? "Hide highlights" : "Show highlights"}
                        </button>
                      </div>
                      {showHighlightView && (
                        <>
                          <HighlightedEvidenceText
                            text={analyzedText}
                            items={analysis.items}
                            sourceFilter="initial"
                            selectedItemId={selectedItemId}
                            onSelectItem={(id) => {
                              setSelectedItemId(id);
                              setActiveTab("evidence");
                            }}
                          />
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-200 border border-emerald-500" />
                              <span>Confirmed quote</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-200 border border-amber-500" />
                              <span>Unclear / vague term</span>
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {analysis && (
                  <ClientReplyPanel
                    isUpdating={isUpdating}
                    error={updateError}
                    lastReplyText={lastReplyText}
                    items={analysis.items}
                    selectedItemId={selectedItemId}
                    onSelectItem={(id) => {
                      setSelectedItemId(id);
                      setActiveTab("evidence");
                    }}
                    onSubmitReply={handleUpdateWithReply}
                  />
                )}
              </div>

              {/* Right Column: Structured Brief, Evidence & Questions */}
              <div id="workspace-output" className="lg:col-span-7 min-w-0 space-y-5">
                {isAnalyzing && !analysis ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 animate-pulse shadow-xs">
                    <div className="h-5 w-48 rounded bg-slate-200" />
                    <div className="h-20 w-full rounded bg-slate-100" />
                    <div className="h-20 w-full rounded bg-slate-100" />
                    <div className="h-20 w-full rounded bg-slate-100" />
                  </div>
                ) : !analysis ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-3 shadow-xs">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      {activeTab === "evidence"
                        ? "Evidence & Gaps — ready to verify"
                        : activeTab === "brief"
                          ? "Draft Brief & Checklist — confirmed facts only"
                          : "Client Questions — prioritised follow-ups"}
                    </h2>
                    <p className="mx-auto max-w-md text-sm text-slate-600 leading-relaxed">
                      {activeTab === "evidence"
                        ? "Analyze a client message on the left to inspect confirmed quotes, flagged ambiguities, and missing scoping items with exact text offsets."
                        : activeTab === "brief"
                          ? "Analyze a client message to generate a confirmed-only editable project brief, Existing Project Context, interactive checklist, and Markdown export."
                          : "Analyze a client message to generate deduplicated clarification questions grouped by P1 — Must answer first, P2 — Needed before quoting, and P3 — Can follow."}
                    </p>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                      {requestText.trim().length >= 5 && (
                        <button
                          type="button"
                          onClick={() => runAnalyze(requestText, projectTypeOverride)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 transition-colors"
                        >
                          <span>Analyze Current Request</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyFullBriefTop}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                      >
                        <span>Try Sample Request</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Clean Unboxed Typographic Summary Strip */}
                    <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-semibold text-slate-900">
                          {PROJECT_TYPE_LABELS[analysis.projectType]} Project
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-emerald-700 font-medium tabular-nums">
                          {confirmedCount} Confirmed
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-amber-700 font-medium tabular-nums">
                          {unclearCount} Unclear
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-red-700 font-medium tabular-nums">
                          {missingCount} Missing
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                        <ShieldCheck
                          className="h-4 w-4 text-slate-600 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {analysis.aiUsed ? "Rules + Verified AI" : "Rules Engine"}
                          {analysis.rejectedCount > 0
                            ? ` · ${analysis.rejectedCount} unquoted claim${analysis.rejectedCount === 1 ? "" : "s"} blocked`
                            : ""}
                        </span>
                      </div>
                    </div>

                    {/* Primary Workspace Tabs */}
                    <div
                      role="tablist"
                      aria-label="Brief workspace views"
                      className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "evidence"}
                        onClick={() => setActiveTab("evidence")}
                        className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                          activeTab === "evidence"
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Evidence & Gaps ({analysis.items.length})
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "brief"}
                        onClick={() => setActiveTab("brief")}
                        className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          activeTab === "brief"
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Draft Brief & Checklist
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "questions"}
                        onClick={() => setActiveTab("questions")}
                        className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                          activeTab === "questions"
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Client Questions ({clientQuestionCount})
                      </button>
                    </div>

                    {activeTab === "evidence" && (
                      <EvidencePanel
                        items={analysis.items}
                        selectedItemId={selectedItemId}
                        onSelectItem={setSelectedItemId}
                        onUpdateItem={handleUpdateItem}
                        onDeleteItem={handleDeleteItem}
                      />
                    )}

                    {activeTab === "brief" && (
                      <DraftBriefPanel
                        analysis={analysis}
                        originalText={pastedRequestText || analyzedText}
                        onBriefTextChange={(markdown) => {
                          latestBriefMarkdownRef.current = markdown;
                        }}
                      />
                    )}

                    {activeTab === "questions" && (
                      <QuestionsPanel
                        items={analysis.items}
                        projectType={analysis.projectType}
                        onUpdateItem={handleUpdateItem}
                      />
                    )}
                  </>
                )}
              </div>
            </div>
          </main>
      )}
    </div>
  );
}
