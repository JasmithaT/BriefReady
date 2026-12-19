import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildConfirmedBriefSections,
  buildEditableBriefFields,
  computeChecklistProgress,
  formatClientQuestionsEmail,
  formatDeliverablesChecklistText,
  formatDraftBriefMarkdown,
  formatEditableBriefMarkdown,
  getStandardDeliverablesToAgree,
} from "../../client/src/utils/briefFormatter.ts";
import { deduplicateClientQuestions } from "../../shared/questionDeduplicator.ts";
import { createApp } from "../app.ts";
import { resolveLlmConfig } from "../llm.ts";
import {
  analyzeRequest,
  narrowWebsiteDeliverableQuotes,
  updateAnalysisWithReply,
} from "../pipeline.ts";
import { crossCheckAndFilterQuestions } from "../questionCrossChecker.ts";
import { detectProjectType } from "../rulesEngine.ts";
import { verifyAndFilterItems, verifyQuoteAgainstText } from "../verifier.ts";

describe("Quote-Verification Guard", () => {
  const source = "We need a modern website with a contact form by December 20. Budget is $3,000.";

  it("verifies exact quotes and sets accurate character offsets", () => {
    const match = verifyQuoteAgainstText(source, "contact form");
    expect(match).not.toBeNull();
    expect(match?.quote).toBe("contact form");
    expect(source.slice(match!.start, match!.end)).toBe("contact form");
  });

  it("recovers exact original casing on case-insensitive matches", () => {
    const match = verifyQuoteAgainstText(source, "by december 20");
    expect(match).not.toBeNull();
    expect(match?.quote).toBe("by December 20");
    expect(source.slice(match!.start, match!.end)).toBe("by December 20");
  });

  it("rejects paraphrased or hallucinated quotes and increments rejectedCount", () => {
    const { items, rejectedCount } = verifyAndFilterItems(source, [
      {
        id: "ai-1",
        status: "confirmed",
        category: "budget",
        title: "Budget around $3k",
        quote: "The client has three thousand dollars allocated",
        source: "ai",
      },
      {
        id: "ai-2",
        status: "unclear",
        category: "style",
        title: "Modern design",
        quote: "modern",
        question: "What does modern mean?",
        priority: 2,
        source: "ai",
      },
      {
        id: "ai-3",
        status: "confirmed",
        category: "feature",
        title: "E-commerce checkout",
        source: "ai",
      },
    ]);

    expect(rejectedCount).toBe(2);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe("ai-2");
    expect(items[0].quote).toBe("modern");
  });

  it("strips any accidental quote fields from missing items", () => {
    const { items } = verifyAndFilterItems(source, [
      {
        id: "missing-1",
        status: "missing",
        category: "scope",
        title: "Revision count",
        quote: "invented quote",
        question: "How many revisions do you expect?",
        priority: 2,
        source: "ai",
      },
    ]);

    expect(items).toHaveLength(1);
    expect(items[0].quote).toBeUndefined();
    expect(items[0].start).toBeUndefined();
    expect(items[0].end).toBeUndefined();
  });
});

describe("Project Type Detection & Rules Engine", () => {
  it("detects website, app, design, content, and video requests", () => {
    expect(detectProjectType("Build a 5-page WordPress website with a contact form")).toBe("website");
    expect(detectProjectType("We want an iOS and Android mobile app with user login")).toBe("app");
    expect(detectProjectType("Need a new logo and brand guidelines in Figma")).toBe("design");
    expect(detectProjectType("Looking for 4 SEO blog posts of 1500 words each")).toBe("content");
    expect(detectProjectType("Edit a 60s YouTube promo video with raw footage and voiceover")).toBe("video");
  });

  it("never lets vague terms settle missing budget or deadline checklists", async () => {
    const analysis = await analyzeRequest({
      text: "We need a modern, clean website quickly for an affordable price, etc.",
      disableAi: true,
    });

    expect(analysis.projectType).toBe("website");
    const unclearQuotes = analysis.items
      .filter((i) => i.status === "unclear")
      .map((i) => i.quote?.toLowerCase());
    expect(unclearQuotes).toContain("modern");
    expect(unclearQuotes).toContain("quickly");
    expect(unclearQuotes).toContain("affordable");
    expect(unclearQuotes).toContain("etc");

    const missingCategories = analysis.items
      .filter((i) => i.status === "missing")
      .map((i) => i.category);
    expect(missingCategories).toContain("date");
    expect(missingCategories).toContain("budget");
  });

  it("merges a client reply via updateAnalysisWithReply and clears resolved gaps", async () => {
    const originalText =
      "We need a simple website with a contact form quickly for an affordable price.";
    const initial = await analyzeRequest({ text: originalText, disableAi: true });

    const replyText =
      "We need 5 pages: Home, About, Services, Blog, Contact. Budget is $3,500 and launch by June 15. I will send the photos and copy.";
    const updated = await updateAnalysisWithReply({
      originalText,
      replyText,
      existingAnalysis: initial,
      disableAi: true,
    });

    const confirmedFromReply = updated.items.filter(
      (i) => i.status === "confirmed" && i.source === "client-reply"
    );
    expect(confirmedFromReply.length).toBeGreaterThanOrEqual(3);
    expect(
      confirmedFromReply.every(
        (i) =>
          typeof i.start === "number" &&
          typeof i.end === "number" &&
          replyText.slice(i.start, i.end) === i.quote
      )
    ).toBe(true);

    const remainingMissingCategories = updated.items
      .filter((i) => i.status === "missing")
      .map((i) => i.category);
    expect(remainingMissingCategories).not.toContain("budget");
    expect(remainingMissingCategories).not.toContain("date");
    expect(remainingMissingCategories).not.toContain("responsibility");
  });
});

describe("Express API Validation & Rate Limiting", () => {
  let server: http.Server;
  let baseUrl = "";

  beforeAll(async () => {
    const app = createApp({ disableRateLimit: false, disableAi: true });
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("returns 400 when request text is shorter than 5 chars", async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "hi" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when request text exceeds 4000 chars", async () => {
    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "a".repeat(4001) }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 200 with verified analysis for valid input and supports /api/update", async () => {
    const analyzeRes = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Need a modern landing page with a contact form soon.",
      }),
    });
    expect(analyzeRes.status).toBe(200);
    const analysis = await analyzeRes.json();
    expect(analysis.projectType).toBe("website");
    expect(Array.isArray(analysis.items)).toBe(true);

    const updateRes = await fetch(`${baseUrl}/api/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originalText: "Need a modern landing page with a contact form soon.",
        replyText: "Budget is $1,500 and launch by July 10.",
        existingAnalysis: analysis,
      }),
    });
    expect(updateRes.status).toBe(200);
    const updated = await updateRes.json();
    expect(
      updated.items.some(
        (i: { status: string; category: string }) =>
          i.status === "confirmed" && i.category === "budget"
      )
    ).toBe(true);
  });

  it("enforces the 20 requests/min rate limit on /api/*", async () => {
    const rateLimitedApp = createApp({ disableRateLimit: false, disableAi: true });
    let rlUrl = "";
    const rlServer = await new Promise<http.Server>((resolve) => {
      const s = rateLimitedApp.listen(0, "127.0.0.1", () => {
        const addr = s.address();
        if (addr && typeof addr === "object") {
          rlUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve(s);
      });
    });

    try {
      const statuses: number[] = [];
      for (let i = 0; i < 21; i++) {
        const res = await fetch(`${rlUrl}/api/health`);
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
      expect(statuses[20]).toBe(429);
    } finally {
      await new Promise<void>((resolve) => rlServer.close(() => resolve()));
    }
  });
});

describe("Duplicate Question Detection", () => {
  it("combines duplicate budget questions into one clear question", () => {
    const result = deduplicateClientQuestions(
      [
        {
          id: "q-1",
          status: "unclear",
          category: "budget",
          title: "Budget",
          quote: "affordable",
          question: "What is your budget?",
          priority: 1,
          source: "ai",
        },
        {
          id: "q-2",
          status: "missing",
          category: "budget",
          title: "Approved budget range",
          question: "What budget range have you allocated?",
          priority: 1,
          source: "rules",
        },
      ],
      "website"
    );

    expect(result).toHaveLength(1);
    expect(result[0].question).toBe(
      "What is your approved budget range for this project?"
    );
    expect(result[0].mergedCount).toBe(2);
    expect(result[0].priority).toBe(1);
  });

  it("combines duplicate timeline/launch date questions into one clear question", () => {
    const result = deduplicateClientQuestions(
      [
        {
          id: "t-1",
          status: "unclear",
          category: "date",
          title: "Timeline",
          quote: "quickly",
          question: "When do you need the project?",
          priority: 1,
          source: "ai",
        },
        {
          id: "t-2",
          status: "missing",
          category: "date",
          title: "Target launch date",
          question: "What is your target launch date?",
          priority: 1,
          source: "rules",
        },
      ],
      "app"
    );

    expect(result).toHaveLength(1);
    expect(result[0].question).toBe(
      "What is your expected project launch date?"
    );
    expect(result[0].mergedCount).toBe(2);
  });

  it("combines semantically similar custom AI questions while preserving distinct requirements", () => {
    const result = deduplicateClientQuestions(
      [
        {
          id: "pay-1",
          status: "missing",
          category: "feature",
          title: "Payment gateway",
          question: "Which payment gateway should we integrate?",
          priority: 2,
          source: "ai",
        },
        {
          id: "pay-2",
          status: "missing",
          category: "feature",
          title: "Payment processor",
          question: "What payment processor do you want to use?",
          priority: 2,
          source: "ai",
        },
        {
          id: "len-1",
          status: "missing",
          category: "scope",
          title: "Word count",
          question: "What target word count or length do you expect per piece?",
          priority: 1,
          source: "rules",
        },
        {
          id: "qty-1",
          status: "missing",
          category: "scope",
          title: "Exact piece count",
          question: "How many exact pieces of content do you need?",
          priority: 1,
          source: "rules",
        },
      ],
      "content"
    );

    expect(result).toHaveLength(3);
    expect(result.some((q) => q.question.includes("word count"))).toBe(true);
    expect(result.some((q) => q.question.includes("pieces of content"))).toBe(
      true
    );
  });

  it("works across all project types and formats questions into the 3 priority groups", async () => {
    const samples = [
      {
        type: "website" as const,
        text: "We need a modern, clean website quickly for an affordable price, etc.",
      },
      {
        type: "app" as const,
        text: "Build a simple, scalable mobile app soon with reasonable pricing.",
      },
      {
        type: "design" as const,
        text: "Need a creative, minimal logo quickly with affordable rates.",
      },
      {
        type: "content" as const,
        text: "Need some SEO blog posts quickly for a reasonable budget.",
      },
      {
        type: "video" as const,
        text: "Edit a cinematic promo video ASAP with affordable pricing.",
      },
      {
        type: "other" as const,
        text: "Need a simple custom consulting deliverable soon for a reasonable cost.",
      },
    ];

    for (const sample of samples) {
      const analysis = await analyzeRequest({
        text: sample.text,
        projectType: sample.type,
        disableAi: true,
      });
      const deduped = deduplicateClientQuestions(
        analysis.items,
        analysis.projectType
      );
      const budgetQs = deduped.filter((q) => q.intentKey === "budget");
      const timelineQs = deduped.filter((q) => q.intentKey === "timeline");
      expect(budgetQs.length).toBeLessThanOrEqual(1);
      expect(timelineQs.length).toBeLessThanOrEqual(1);

      const email = formatClientQuestionsEmail(
        analysis.items,
        undefined,
        analysis.projectType
      );
      expect(email).toContain("Must clarify first:");
    }
  });
});

describe("LLM Model Configuration Guard", () => {
  it("replaces deprecated gemini-2.5-flash with an active Gemini model", () => {
    const prevAiEnabled = process.env.AI_ENABLED;
    const prevKey = process.env.LLM_API_KEY;
    const prevModel = process.env.LLM_MODEL;
    const prevProvider = process.env.LLM_PROVIDER;
    try {
      process.env.AI_ENABLED = "true";
      process.env.LLM_PROVIDER = "gemini";
      process.env.LLM_API_KEY = "test-key-placeholder";
      process.env.LLM_MODEL = "gemini-2.5-flash";

      const cfg = resolveLlmConfig();
      expect(cfg).not.toBeNull();
      expect(cfg?.model).toBe("gemini-4-hydrogen");
    } finally {
      if (prevAiEnabled === undefined) delete process.env.AI_ENABLED;
      else process.env.AI_ENABLED = prevAiEnabled;
      if (prevKey === undefined) delete process.env.LLM_API_KEY;
      else process.env.LLM_API_KEY = prevKey;
      if (prevModel === undefined) delete process.env.LLM_MODEL;
      else process.env.LLM_MODEL = prevModel;
      if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prevProvider;
    }
  });

  it("returns null when AI_ENABLED is unset", () => {
    const prevAiEnabled = process.env.AI_ENABLED;
    const prevKey = process.env.LLM_API_KEY;
    const prevProvider = process.env.LLM_PROVIDER;
    try {
      delete process.env.AI_ENABLED;
      process.env.LLM_PROVIDER = "gemini";
      process.env.LLM_API_KEY = "test-key-placeholder";

      expect(resolveLlmConfig()).toBeNull();
    } finally {
      if (prevAiEnabled === undefined) delete process.env.AI_ENABLED;
      else process.env.AI_ENABLED = prevAiEnabled;
      if (prevKey === undefined) delete process.env.LLM_API_KEY;
      else process.env.LLM_API_KEY = prevKey;
      if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prevProvider;
    }
  });

  it('returns null when AI_ENABLED is "false"', () => {
    const prevAiEnabled = process.env.AI_ENABLED;
    const prevKey = process.env.LLM_API_KEY;
    const prevProvider = process.env.LLM_PROVIDER;
    try {
      process.env.AI_ENABLED = "false";
      process.env.LLM_PROVIDER = "gemini";
      process.env.LLM_API_KEY = "test-key-placeholder";

      expect(resolveLlmConfig()).toBeNull();
    } finally {
      if (prevAiEnabled === undefined) delete process.env.AI_ENABLED;
      else process.env.AI_ENABLED = prevAiEnabled;
      if (prevKey === undefined) delete process.env.LLM_API_KEY;
      else process.env.LLM_API_KEY = prevKey;
      if (prevProvider === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prevProvider;
    }
  });
});

describe("Project Brief Generation Logic", () => {
  it("merges duplicate deliverables, repeated words, and overlapping features", async () => {
    const text =
      "We need a new website. The website needs online booking and a booking system, plus a contact form.";
    const analysis = await analyzeRequest({ text, disableAi: true });
    const sections = buildConfirmedBriefSections(analysis);

    // "a new website" and "The website" must merge into a single deliverable
    expect(sections.deliverables).toHaveLength(1);
    expect(sections.deliverables[0].quote?.toLowerCase()).toContain("website");

    // "online booking" and "booking system" must merge into one booking feature, plus "contact form"
    const bookingItems = sections.scopeAndFeatures.filter((i) =>
      `${i.title} ${i.quote ?? ""}`.toLowerCase().includes("booking")
    );
    expect(bookingItems).toHaveLength(1);
    expect(
      sections.scopeAndFeatures.some((i) =>
        (i.quote ?? "").toLowerCase().includes("contact form")
      )
    ).toBe(true);

    const checklist = formatDeliverablesChecklistText(analysis);
    const bookingOccurrences = checklist.toLowerCase().match(/booking/g) ?? [];
    expect(bookingOccurrences.length).toBeLessThanOrEqual(2); // title + quote on single line
  });

  it("distinguishes existing systems/assets/integrations from requested deliverables", async () => {
    const text =
      "We currently have a WordPress website and already use Shopify, and our backend integrates with our HubSpot CRM. We need a mobile app similar to Airbnb.";
    const analysis = await analyzeRequest({ text, disableAi: true });
    const sections = buildConfirmedBriefSections(analysis);

    expect(analysis.projectType).toBe("app");

    // Mobile app is the requested deliverable; WordPress website & Shopify are existing context
    expect(sections.deliverables).toHaveLength(1);
    expect(sections.deliverables[0].quote?.toLowerCase()).toContain("mobile app");

    const contextText = sections.existingContext
      .map((i) => `${i.title} ${i.quote ?? ""}`.toLowerCase())
      .join(" | ");
    expect(contextText).toContain("wordpress");
    expect(contextText).toContain("hubspot");

    // Existing context items must appear in markdown under Existing Project Context, not deliverables
    const markdown = formatDraftBriefMarkdown(analysis);
    expect(markdown).toContain("## Existing Project Context");
    expect(markdown).toContain("Existing context:");
  });

  it("flags unclear deliverable ownership unless ownership is explicitly stated", async () => {
    const unclearOwnershipReq = await analyzeRequest({
      text: "We need a 5-page website with custom photos and written content.",
      disableAi: true,
    });
    const ownershipFlags = unclearOwnershipReq.items.filter(
      (i) => i.status === "unclear" && i.category === "responsibility"
    );
    expect(ownershipFlags.length).toBeGreaterThanOrEqual(2);
    expect(
      ownershipFlags.every(
        (i) =>
          typeof i.quote === "string" &&
          typeof i.start === "number" &&
          typeof i.end === "number" &&
          Boolean(i.question)
      )
    ).toBe(true);

    const clearOwnershipReq = await analyzeRequest({
      text: "We need a 5-page website. I will send the photos and written content.",
      disableAi: true,
    });
    const clearOwnershipFlags = clearOwnershipReq.items.filter(
      (i) =>
        i.status === "unclear" &&
        i.category === "responsibility" &&
        i.id.startsWith("unclear-ownership-")
    );
    expect(clearOwnershipFlags).toHaveLength(0);
    expect(
      clearOwnershipReq.items.some(
        (i) => i.status === "confirmed" && i.category === "responsibility"
      )
    ).toBe(true);
  });
});

describe("Clarification Question Generation & Cross-Checking", () => {
  it("never asks for already-provided budget, firm deadline, platforms, pages, or revisions", async () => {
    const text =
      "We need a 5-page WordPress website with a contact form and 2 rounds of revisions. Budget is $4,500 (reasonable pricing) and we will launch by November 15.";
    const analysis = await analyzeRequest({ text, disableAi: true });
    const questions = deduplicateClientQuestions(
      analysis.items,
      analysis.projectType
    ).map((q) => q.question.toLowerCase());

    expect(questions.some((q) => q.includes("budget"))).toBe(false);
    expect(questions.some((q) => q.includes("launch date"))).toBe(false);
    expect(questions.some((q) => q.includes("exact pages"))).toBe(false);
    expect(questions.some((q) => q.includes("revision"))).toBe(false);
  });

  it("cross-checks AI questions against the original client message and strips redundant ones", () => {
    const originalText =
      "Build a mobile app for iOS and Android with user login and Stripe payments. Budget is $6,000 and launch by October 20.";
    const filtered = crossCheckAndFilterQuestions(originalText, [
      {
        id: "c-1",
        status: "confirmed",
        category: "budget",
        title: "Budget: $6,000",
        quote: "$6,000",
        source: "rules",
      },
      {
        id: "c-2",
        status: "confirmed",
        category: "date",
        title: "Target date: by October 20",
        quote: "by October 20",
        source: "rules",
      },
      {
        id: "c-3",
        status: "confirmed",
        category: "feature",
        title: "Stripe payments",
        quote: "Stripe payments",
        source: "rules",
      },
      {
        id: "ai-dup-budget",
        status: "missing",
        category: "budget",
        title: "Allocated budget",
        question: "What is your budget range for this project?",
        priority: 1,
        source: "ai",
      },
      {
        id: "ai-dup-date",
        status: "missing",
        category: "date",
        title: "Target launch date",
        question: "What is your target launch date?",
        priority: 1,
        source: "ai",
      },
      {
        id: "ai-dup-platform",
        status: "missing",
        category: "constraint",
        title: "Target platforms",
        question: "Which platforms must v1 support—iOS, Android, or web?",
        priority: 1,
        source: "ai",
      },
      {
        id: "ai-valid-roles",
        status: "missing",
        category: "scope",
        title: "User roles",
        question: "Are there admin or moderator roles besides standard users?",
        priority: 2,
        source: "ai",
      },
    ]);

    const remainingQuestions = filtered.filter((i) => i.status !== "confirmed");
    expect(remainingQuestions).toHaveLength(1);
    expect(remainingQuestions[0].id).toBe("ai-valid-roles");
  });

  it("asks only about missing format, quantity, or delivery date for confirmed responsibilities", async () => {
    const partialResp = await analyzeRequest({
      text: "We need a 5-page website with a contact form. I will send the photos once we start.",
      disableAi: true,
    });
    const photoFollowUps = partialResp.items.filter(
      (i) => i.status === "unclear" && i.category === "responsibility"
    );
    expect(photoFollowUps).toHaveLength(1);
    expect(photoFollowUps[0].question?.toLowerCase()).toContain("format");
    expect(photoFollowUps[0].question?.toLowerCase()).toContain("quantity");
    expect(photoFollowUps[0].question?.toLowerCase()).toContain("delivery date");
    // Must NOT ask who provides the photos
    expect(photoFollowUps[0].question?.toLowerCase()).not.toContain(
      "who will supply"
    );

    // Providing quantity & format via client reply narrows remaining missing details to only delivery date
    const afterFormatQtyReply = await updateAnalysisWithReply({
      originalText:
        "We need a 5-page website with a contact form. I will send the photos once we start.",
      replyText: "The photos will be 12 PNG files.",
      existingAnalysis: partialResp,
      disableAi: true,
    });
    const afterQtyFollowUps = afterFormatQtyReply.items.filter(
      (i) => i.id.startsWith("resp-followup-")
    );
    expect(afterQtyFollowUps).toHaveLength(1);
    expect(afterQtyFollowUps[0].question?.toLowerCase()).toContain("delivery date");
    expect(afterQtyFollowUps[0].question?.toLowerCase()).not.toContain("format");
    expect(afterQtyFollowUps[0].question?.toLowerCase()).not.toContain("quantity");

    // When format, quantity, AND delivery date are all provided, zero responsibility follow-up questions remain
    const completeResp = await analyzeRequest({
      text: "We need a 5-page website with a contact form. I will send 10 PNG photos by May 20.",
      disableAi: true,
    });
    expect(
      completeResp.items.filter((i) => i.id.startsWith("resp-followup-"))
    ).toHaveLength(0);
  });

  it("preserves tentative timelines and asks for confirmation rather than treating them as unknown", async () => {
    const text =
      "We need a 5-page website with a contact form. We are aiming for mid-May for launch, and budget is $3,000.";
    const analysis = await analyzeRequest({ text, disableAi: true });

    // Must not be marked confirmed, and must not emit generic "target launch date" missing item
    expect(
      analysis.items.some((i) => i.status === "confirmed" && i.category === "date")
    ).toBe(false);
    expect(
      analysis.items.some((i) => i.status === "missing" && i.category === "date")
    ).toBe(false);

    const deduped = deduplicateClientQuestions(
      analysis.items,
      analysis.projectType
    );
    const dateQuestions = deduped.filter((q) => q.category === "date");
    expect(dateQuestions).toHaveLength(1);
    expect(dateQuestions[0].question.toLowerCase()).toContain("mid-may");
    expect(dateQuestions[0].question.toLowerCase()).toContain("confirm");
  });
});

describe("Editable Brief Sections, Checklist Progress & Client Reply Verification", () => {
  it("builds editable brief sections with To be confirmed defaults and renders edited markdown without mutating original items", async () => {
    const text =
      "We already have a WordPress website. We need a mobile app with user login and Stripe payments.";
    const analysis = await analyzeRequest({ text, disableAi: true });
    const snapshot = JSON.stringify(analysis.items);

    const fields = buildEditableBriefFields(analysis);
    expect(fields.deadline).toBe("To be confirmed");
    expect(fields.budget).toBe("To be confirmed");
    expect(fields.existingContext.toLowerCase()).toContain("wordpress");
    expect(fields.pagesAndDeliverables.toLowerCase()).toContain("mobile app");

    const editedFields = {
      ...fields,
      notes: "Client prefers weekly status emails.",
      definitionOfDone: "Published to TestFlight and Play Store internal track.",
    };
    const markdown = formatEditableBriefMarkdown(analysis, editedFields, [
      "QA device matrix check",
    ]);

    expect(markdown).toContain("## Existing Project Context");
    expect(markdown).toContain("## Notes");
    expect(markdown).toContain("Client prefers weekly status emails.");
    expect(markdown).toContain(
      "Published to TestFlight and Play Store internal track."
    );
    expect(markdown).toContain("- [ ] QA device matrix check");
    expect(markdown).toContain("- To be confirmed");
    // Must not alter original analysis evidence items
    expect(JSON.stringify(analysis.items)).toBe(snapshot);
  });

  it("computes deliverables checklist progress accurately", () => {
    expect(computeChecklistProgress([], {})).toEqual({
      total: 0,
      completed: 0,
      percentage: 0,
    });

    expect(
      computeChecklistProgress(["t1", "t2", "t3", "t4"], {
        t1: true,
        t3: true,
      })
    ).toEqual({
      total: 4,
      completed: 2,
      percentage: 50,
    });
  });

  it("keeps vague client replies unclear, keeps unanswered items missing, and preserves original confirmed items", async () => {
    const originalText =
      "We need a 5-page website with a contact form. Budget is unclear.";
    const initial = await analyzeRequest({ text: originalText, disableAi: true });

    const vagueReply = "We want to keep pricing affordable and launch soon.";
    const updated = await updateAnalysisWithReply({
      originalText,
      replyText: vagueReply,
      existingAnalysis: initial,
      disableAi: true,
    });

    // Original confirmed items must still be present
    expect(
      updated.items.some(
        (i) =>
          i.status === "confirmed" &&
          (i.quote ?? "").toLowerCase().includes("contact form")
      )
    ).toBe(true);

    // Vague terms from reply must remain unclear with reply offsets, never promoted to confirmed budget/date
    expect(
      updated.items.some((i) => i.status === "confirmed" && i.category === "budget")
    ).toBe(false);
    expect(
      updated.items.some((i) => i.status === "confirmed" && i.category === "date")
    ).toBe(false);

    const replyUnclear = updated.items.filter(
      (i) => i.source === "client-reply" && i.status === "unclear"
    );
    expect(replyUnclear.length).toBeGreaterThanOrEqual(2);
    expect(
      replyUnclear.every(
        (i) =>
          typeof i.start === "number" &&
          typeof i.end === "number" &&
          vagueReply.slice(i.start, i.end) === i.quote
      )
    ).toBe(true);

    // Unanswered budget/deadline checklists must still be missing
    const missingCats = updated.items
      .filter((i) => i.status === "missing")
      .map((i) => i.category);
    expect(missingCats).toContain("budget");
    expect(missingCats).toContain("date");
  });
});

describe("Website Noun-Only Quote, Standard Deliverables & Original Client Request", () => {
  it("quotes only 'website' instead of 'Build a modern website' so it does not overlap 'modern'", async () => {
    const text = "Build a modern website quickly";
    const analysis = await analyzeRequest({ text, disableAi: true });

    const deliverables = analysis.items.filter(
      (i) => i.status === "confirmed" && i.category === "deliverable"
    );
    expect(deliverables).toHaveLength(1);
    expect(deliverables[0].quote).toBe("website");
    expect(deliverables[0].start).toBe(text.indexOf("website"));
    expect(deliverables[0].end).toBe(
      text.indexOf("website") + "website".length
    );

    const modernUnclear = analysis.items.find(
      (i) => i.status === "unclear" && i.quote?.toLowerCase() === "modern"
    );
    expect(modernUnclear).toBeDefined();
    expect((deliverables[0].start ?? 0) >= (modernUnclear?.end ?? 0)).toBe(true);

    // Also verifies narrowWebsiteDeliverableQuotes strips broader AI quotes like "Build a modern website"
    const [narrowed] = narrowWebsiteDeliverableQuotes(text, [
      {
        id: "ai-web",
        status: "confirmed",
        category: "deliverable",
        title: "Build a modern website",
        quote: "Build a modern website",
        start: 0,
        end: "Build a modern website".length,
        source: "ai",
      },
    ]);
    expect(narrowed.quote).toBe("website");
    expect(narrowed.start).toBe(text.indexOf("website"));
    expect(narrowed.end).toBe(text.indexOf("website") + "website".length);
  });

  it("includes 6-8 Standard deliverables to agree (To be confirmed) below confirmed checklist and keeps confirmed checklist intact", async () => {
    const types = ["website", "app", "design", "content", "video", "other"] as const;
    for (const type of types) {
      const list = getStandardDeliverablesToAgree(type);
      expect(list.length).toBeGreaterThanOrEqual(6);
      expect(list.length).toBeLessThanOrEqual(8);
    }

    const originalText = "Build a modern website quickly";
    const analysis = await analyzeRequest({ text: originalText, disableAi: true });
    const fields = buildEditableBriefFields(analysis);
    const md = formatEditableBriefMarkdown(analysis, fields, [], originalText);

    const confirmedHeadingIdx = md.indexOf("## Confirmed Deliverables Checklist");
    const standardHeadingIdx = md.indexOf(
      "## Standard deliverables to agree (To be confirmed)"
    );
    const unresolvedHeadingIdx = md.indexOf("## Unresolved Items (To be confirmed)");
    expect(confirmedHeadingIdx).toBeGreaterThan(-1);
    expect(standardHeadingIdx).toBeGreaterThan(confirmedHeadingIdx);
    expect(unresolvedHeadingIdx).toBeGreaterThan(standardHeadingIdx);

    const standardSection = md.slice(standardHeadingIdx, unresolvedHeadingIdx);
    for (const item of getStandardDeliverablesToAgree("website")) {
      expect(standardSection).toContain(`- ${item} — To be confirmed`);
    }

    // Confirmed checklist export remains strictly confirmed-only
    const checklistText = formatDeliverablesChecklistText(analysis);
    expect(checklistText).not.toContain("Sitemap & page structure");
  });

  it("adds Original Client Request as the final section with the exact pasted text", async () => {
    const exactPasted =
      "  Build a modern website quickly\n\nNeeds 5 pages and a contact form.  ";
    const analysis = await analyzeRequest({
      text: exactPasted.trim(),
      disableAi: true,
    });
    const fields = buildEditableBriefFields(analysis);
    const editedFields = {
      ...fields,
      notes: "Unsaved note edit check",
    };

    const editableMd = formatEditableBriefMarkdown(
      analysis,
      editedFields,
      [],
      exactPasted
    );
    const draftMd = formatDraftBriefMarkdown(analysis, [], exactPasted);

    for (const md of [editableMd, draftMd]) {
      const marker = "## Original Client Request\n";
      const idx = md.indexOf(marker);
      expect(idx).toBeGreaterThan(-1);
      expect(md.slice(idx + marker.length)).toBe(exactPasted);
    }
    expect(editableMd).toContain("Unsaved note edit check");
  });
});
