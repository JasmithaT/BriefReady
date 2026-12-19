import { describe, expect, it } from "vitest";
import { analyzeRequest } from "../pipeline.ts";
import {
  buildEditableBriefFields,
  formatEditableBriefMarkdown,
} from "../../client/src/utils/briefFormatter.ts";

const GYM_APP_REQUEST =
  "Hi, we run a small gym in Erode. We need a modern mobile app for our members, around 8 screens, maybe 10 if the booking part needs it. Our budget is ₹1.5 lakh, but we could stretch to ₹2 lakh if it's really good. We don't want a website, only the app. Actually, a simple landing page would also be nice. It should be ready by December 31, we have a launch event on January 15. Make it look premium and easy to use. We will send the logo and photos soon. Payment should be 50% upfront.";

function assertExactQuotes(text: string, items: Array<{ quote?: string; start?: number; end?: number }>) {
  for (const item of items) {
    if (item.quote !== undefined) {
      expect(typeof item.start).toBe("number");
      expect(typeof item.end).toBe("number");
      expect(text.slice(item.start!, item.end!)).toBe(item.quote);
    }
  }
}

describe("Rules Engine Fixes (negation, soft wants, client assets, payment terms, project type)", () => {
  it("handles the gym app request accurately with exact quote offsets", async () => {
    const analysis = await analyzeRequest({
      text: GYM_APP_REQUEST,
      disableAi: true,
    });

    assertExactQuotes(GYM_APP_REQUEST, analysis.items);

    // 5. Project type: mobile app, with app missing items (no website domain/CMS questions)
    expect(analysis.projectType).toBe("app");
    const missingItems = analysis.items.filter((i) => i.status === "missing");
    expect(missingItems.some((i) => /\bplatforms?\b|\bapp store\b|\buser roles\b/i.test(i.title))).toBe(true);
    expect(missingItems.some((i) => /\bdomain\b|\bCMS\b/i.test(`${i.title} ${i.question ?? ""}`))).toBe(false);

    // 1. Negation: no confirmed "website" deliverable; one confirmed constraint "Client excluded: website"
    expect(
      analysis.items.some(
        (i) =>
          i.status === "confirmed" &&
          i.category === "deliverable" &&
          /website/i.test(`${i.title} ${i.quote ?? ""}`)
      )
    ).toBe(false);
    const excludedWebsite = analysis.items.find(
      (i) =>
        i.status === "confirmed" &&
        i.category === "constraint" &&
        i.title === "Client excluded: website"
    );
    expect(excludedWebsite).toBeDefined();
    expect(excludedWebsite?.quote).toBe("don't want a website");

    const fields = buildEditableBriefFields(analysis);
    const briefMd = formatEditableBriefMarkdown(analysis, fields, [], GYM_APP_REQUEST);
    expect(fields.pagesAndDeliverables.toLowerCase()).not.toContain("website");
    const checklistSection =
      briefMd.split("## Confirmed Deliverables Checklist")[1]?.split("## ")[0] ?? "";
    expect(checklistSection.toLowerCase()).not.toContain("website");

    // 2. Soft wants: "a simple landing page would also be nice" is Unclear, not Confirmed
    expect(
      analysis.items.some(
        (i) =>
          i.status === "confirmed" &&
          /landing page/i.test(`${i.title} ${i.quote ?? ""}`)
      )
    ).toBe(false);
    const softLandingPage = analysis.items.find(
      (i) =>
        i.status === "unclear" &&
        i.quote === "a simple landing page would also be nice"
    );
    expect(softLandingPage).toBeDefined();
    expect(softLandingPage?.question).toBe(
      "Is the landing page included in scope, or optional?"
    );

    // 3. Client-supplied assets: "the logo" is not a deliverable; responsibility appears under Content Responsibilities
    expect(
      analysis.items.some(
        (i) =>
          i.category === "deliverable" &&
          /\blogo\b/i.test(`${i.title} ${i.quote ?? ""}`)
      )
    ).toBe(false);
    const clientAssets = analysis.items.find(
      (i) =>
        i.status === "confirmed" &&
        i.category === "responsibility" &&
        i.title === "Client will provide: logo and photos"
    );
    expect(clientAssets).toBeDefined();
    expect(clientAssets?.quote).toBe("We will send the logo and photos soon");
    expect(fields.contentResponsibilities).toContain(
      "Client will provide: logo and photos"
    );

    // "soon" flagged as an unclear timeline term with a question for the date
    const soonItem = analysis.items.find(
      (i) => i.status === "unclear" && i.category === "date" && i.quote === "soon"
    );
    expect(soonItem).toBeDefined();
    expect(soonItem?.question?.toLowerCase()).toMatch(/date|week/);

    // 4. Payment terms: "Payment" is not a feature; "50% upfront" is a confirmed constraint
    expect(
      analysis.items.some(
        (i) =>
          i.category === "feature" &&
          /\bpayment\b/i.test(`${i.title} ${i.quote ?? ""}`)
      )
    ).toBe(false);
    const paymentConstraint = analysis.items.find(
      (i) =>
        i.status === "confirmed" &&
        i.category === "constraint" &&
        i.title === "Payment terms: 50% upfront"
    );
    expect(paymentConstraint).toBeDefined();
    expect(paymentConstraint?.quote).toBe("Payment should be 50% upfront");
  });

  it("handles negation cues, soft-want cues, client 'give' assets, and payment feature vs term distinctions", async () => {
    const negationCases = [
      { text: "We need a mobile app. We do not want a website.", target: "website", phrase: "do not want a website" },
      { text: "We need a mobile app. We don't need a blog.", target: "blog", phrase: "don't need a blog" },
      { text: "We need a mobile app, no website.", target: "website", phrase: "no website" },
      { text: "We need a mobile app, not a website.", target: "website", phrase: "not a website" },
      { text: "We need a mobile app without a blog.", target: "blog", phrase: "without a blog" },
      { text: "We need a mobile app. Skip the contact form.", target: "contact form", phrase: "Skip the contact form" },
      { text: "We need a mobile app. Never a website.", target: "website", phrase: "Never a website" },
    ];

    for (const c of negationCases) {
      const a = await analyzeRequest({ text: c.text, disableAi: true });
      assertExactQuotes(c.text, a.items);
      expect(a.projectType).toBe("app");
      expect(
        a.items.some(
          (i) =>
            i.status === "confirmed" &&
            (i.category === "deliverable" || i.category === "feature") &&
            i.title.toLowerCase().includes(c.target)
        )
      ).toBe(false);
      const excluded = a.items.find(
        (i) =>
          i.status === "confirmed" &&
          i.category === "constraint" &&
          i.title.toLowerCase() === `client excluded: ${c.target}`
      );
      expect(excluded).toBeDefined();
      expect(excluded?.quote).toBe(c.phrase);
    }

    const softWantPhrases = [
      "We need a mobile app. A dark mode would be nice.",
      "We need a mobile app. Nice to have: dark mode.",
      "We need a mobile app. We would also like dark mode.",
      "We need a mobile app, maybe dark mode.",
      "We need a mobile app, dark mode if possible.",
      "We need a mobile app. We could add dark mode.",
    ];
    for (const text of softWantPhrases) {
      const a = await analyzeRequest({ text, disableAi: true });
      assertExactQuotes(text, a.items);
      expect(
        a.items.some(
          (i) =>
            i.status === "confirmed" &&
            i.category === "feature" &&
            /dark mode/i.test(i.title)
        )
      ).toBe(false);
      expect(
        a.items.some(
          (i) =>
            i.status === "unclear" &&
            /dark mode/i.test(`${i.title} ${i.quote ?? ""}`)
        )
      ).toBe(true);
    }

    const giveAssetsText = "We need a mobile app. We will give the copy and content.";
    const giveAssets = await analyzeRequest({ text: giveAssetsText, disableAi: true });
    assertExactQuotes(giveAssetsText, giveAssets.items);
    expect(
      giveAssets.items.some(
        (i) =>
          i.status === "confirmed" &&
          i.category === "responsibility" &&
          i.title === "Client will provide: copy and content"
      )
    ).toBe(true);

    const featurePayText =
      "We need a website with a payment gateway, online payments, accept payments, and checkout. Payment terms: net 30.";
    const featurePay = await analyzeRequest({ text: featurePayText, disableAi: true });
    assertExactQuotes(featurePayText, featurePay.items);
    const featureTitles = featurePay.items
      .filter((i) => i.status === "confirmed" && i.category === "feature")
      .map((i) => i.title.toLowerCase());
    expect(featureTitles.some((t) => t.includes("payment gateway"))).toBe(true);
    expect(featureTitles.some((t) => t.includes("online payments"))).toBe(true);
    expect(featureTitles.some((t) => t.includes("accept payments"))).toBe(true);
    expect(featureTitles.some((t) => t.includes("checkout"))).toBe(true);
    expect(
      featurePay.items.some(
        (i) =>
          i.status === "confirmed" &&
          i.category === "constraint" &&
          i.title === "Payment terms: net 30"
      )
    ).toBe(true);
  });

  it("keeps monetary units intact, flags base-plus-stretch budgets as Unclear, and preserves cross-sentence budget conflicts", async () => {
    // Gym text: one Unclear base-plus-stretch item, no Confirmed ₹1.5 or ₹2
    const gymAnalysis = await analyzeRequest({
      text: GYM_APP_REQUEST,
      disableAi: true,
    });
    assertExactQuotes(GYM_APP_REQUEST, gymAnalysis.items);
    expect(
      gymAnalysis.items.filter(
        (i) => i.status === "confirmed" && i.category === "budget"
      )
    ).toHaveLength(0);
    const stretchBudget = gymAnalysis.items.filter(
      (i) =>
        i.status === "unclear" &&
        i.category === "budget" &&
        i.title === "Budget given as a base plus stretch: ₹1.5 lakh to ₹2 lakh"
    );
    expect(stretchBudget).toHaveLength(1);
    expect(stretchBudget[0].quote).toBe(
      "budget is ₹1.5 lakh, but we could stretch to ₹2 lakh"
    );
    expect(stretchBudget[0].question).toBe(
      "Which amount is the firm budget, and what is the absolute maximum?"
    );

    // Lone amount with unit stays a normal Confirmed budget with full quote
    const loneCases = [
      { text: "Our budget is 3 lakh for the website.", quote: "budget is 3 lakh" },
      { text: "Budget is ₹50k for a logo.", quote: "Budget is ₹50k" },
      { text: "We can spend $2k on the app.", quote: "$2k" },
      { text: "Fee is Rs. 40,000 for the site.", quote: "Rs. 40,000" },
      { text: "Budget is INR 15,000 for the site.", quote: "Budget is INR 15,000" },
    ];
    for (const c of loneCases) {
      const a = await analyzeRequest({ text: c.text, disableAi: true });
      assertExactQuotes(c.text, a.items);
      const b = a.items.find(
        (i) => i.status === "confirmed" && i.category === "budget"
      );
      expect(b).toBeDefined();
      expect(b?.quote).toBe(c.quote);
    }

    // Separate sentences with lakh amounts trigger a budget conflict
    const lakhConflictText = "Budget is 3 lakh. We can spend up to 8 lakh.";
    const lakhConflictAnalysis = await analyzeRequest({
      text: lakhConflictText,
      disableAi: true,
    });
    assertExactQuotes(lakhConflictText, lakhConflictAnalysis.items);
    const budgetConflicts = lakhConflictAnalysis.conflicts.filter(
      (c) => c.kind === "budget"
    );
    expect(budgetConflicts).toHaveLength(1);
    expect(budgetConflicts[0].quotes.map((q) => q.quote)).toEqual([
      "3 lakh",
      "8 lakh",
    ]);

    // Bakery sample still produces all 4 conflicts
    const bakeryText =
      "I need a 5 page website for my bakery. Actually it should have 10 pages with a gallery. Our budget is $500. We can pay up to $2,000 if needed. We want to launch by March 10. The shop must be live by April 2. I only need a simple site. We also want a blog and online store.";
    const bakeryAnalysis = await analyzeRequest({
      text: bakeryText,
      disableAi: true,
    });
    assertExactQuotes(bakeryText, bakeryAnalysis.items);
    expect(bakeryAnalysis.conflicts).toHaveLength(4);
  });

  it("handles saree boutique online store, modified page counts, Page names and structure, and Constraints & Exclusions", async () => {
    const sareeText =
      "Hello, I want an online store for my saree boutique. I need 12 product pages and 3 category pages. My budget is ₹50,000. Actually, I can go up to ₹80,000 for the full setup. Please finish it by March 5, mujhe jaldi chahiye. I don't want a blog. I need a payment gateway for UPI and cards. We will send the photos and product details. Design should be simple and accha. Payment terms: 50% advance.";
    const analysis = await analyzeRequest({
      text: sareeText,
      disableAi: true,
    });

    assertExactQuotes(sareeText, analysis.items);

    // 1. "online store" is a Confirmed deliverable
    const onlineStore = analysis.items.find(
      (i) =>
        i.status === "confirmed" &&
        i.category === "deliverable" &&
        i.title === "Requested deliverable: online store"
    );
    expect(onlineStore).toBeDefined();
    expect(onlineStore?.quote).toBe("online store");

    // 2. Two confirmed page-count scope items, NO pages conflict between them
    const pageCounts = analysis.items.filter(
      (i) =>
        i.status === "confirmed" &&
        i.category === "scope" &&
        /pages$/i.test(i.quote ?? "")
    );
    expect(pageCounts.map((i) => i.quote)).toEqual([
      "12 product pages",
      "3 category pages",
    ]);
    expect(analysis.conflicts.filter((c) => c.kind === "quantity")).toHaveLength(0);

    // "Exact page list and count" is NOT Missing; replaced with "Page names and structure"
    const missing = analysis.items.filter((i) => i.status === "missing");
    expect(missing.some((i) => i.title === "Exact page list and count")).toBe(false);
    const pageNamesMissing = missing.find(
      (i) => i.title === "Page names and structure"
    );
    expect(pageNamesMissing).toBeDefined();
    expect(pageNamesMissing?.question).toBe(
      "Which pages should the 12 product pages and 3 category pages include?"
    );

    // 3. Constraints & Exclusions appears in Draft Brief with both constraints and matching overview count
    const { formatDraftBriefMarkdown } = await import(
      "../../client/src/utils/briefFormatter.ts"
    );
    const fields = buildEditableBriefFields(analysis);
    const draftMd = formatDraftBriefMarkdown(analysis, [], sareeText);
    const editableMd = formatEditableBriefMarkdown(analysis, fields, [], sareeText);

    for (const md of [draftMd, editableMd]) {
      const section =
        md.split("## Constraints & Exclusions")[1]?.split("## ")[0] ?? "";
      expect(section).toContain('Client excluded: blog (Evidence: "don\'t want a blog")');
      expect(section).toContain(
        'Payment terms: 50% advance (Evidence: "Payment terms: 50% advance")'
      );
    }

    const shownConfirmedLineCount = [
      fields.pagesAndDeliverables,
      fields.confirmedScope,
      fields.requiredFeatures,
      fields.existingContext,
      fields.contentResponsibilities,
      fields.constraintsAndExclusions,
      fields.deadline,
      fields.budget,
      fields.definitionOfDone,
    ]
      .flatMap((val) => val.split(/\n+/).map((l) => l.trim()))
      .filter((l) => l.length > 0 && !/^to be confirmed/i.test(l)).length;
    expect(fields.overview).toContain(`(${shownConfirmedLineCount} confirmed,`);
    expect(shownConfirmedLineCount).toBe(8);

    // Synonyms, negation, soft-want, and 5 landing pages
    for (const syn of [
      "e-commerce store",
      "e-commerce site",
      "e-commerce website",
      "ecommerce",
      "web shop",
      "online shop",
    ]) {
      const text = `I want an ${syn} for my business.`;
      const a = await analyzeRequest({ text, disableAi: true });
      assertExactQuotes(text, a.items);
      const d = a.items.find(
        (i) =>
          i.status === "confirmed" &&
          i.category === "deliverable" &&
          i.title === "Requested deliverable: online store"
      );
      expect(d).toBeDefined();
      expect(d?.quote).toBe(syn);
    }

    const negShop = await analyzeRequest({
      text: "We need a mobile app. We don't want an online store.",
      disableAi: true,
    });
    expect(
      negShop.items.some(
        (i) => i.status === "confirmed" && i.category === "deliverable" && /online store/i.test(i.title)
      )
    ).toBe(false);
    expect(
      negShop.items.some(
        (i) => i.status === "confirmed" && i.category === "constraint" && i.title === "Client excluded: online store"
      )
    ).toBe(true);

    const softShop = await analyzeRequest({
      text: "We need a mobile app. An online store would be nice.",
      disableAi: true,
    });
    expect(
      softShop.items.some(
        (i) => i.status === "confirmed" && i.category === "deliverable" && /online store/i.test(i.title)
      )
    ).toBe(false);
    expect(
      softShop.items.some(
        (i) => i.status === "unclear" && /online store/i.test(i.quote ?? "")
      )
    ).toBe(true);

    const landingPagesText = "We need a website with 5 landing pages.";
    const landingPages = await analyzeRequest({
      text: landingPagesText,
      disableAi: true,
    });
    assertExactQuotes(landingPagesText, landingPages.items);
    expect(
      landingPages.items.some(
        (i) =>
          i.status === "confirmed" &&
          i.category === "scope" &&
          i.quote === "5 landing pages"
      )
    ).toBe(true);

    // No constraints -> Constraints & Exclusions section omitted
    const noConstraintText = "I need a simple website for my bakery.";
    const noConstraint = await analyzeRequest({
      text: noConstraintText,
      disableAi: true,
    });
    const noConstraintFields = buildEditableBriefFields(noConstraint);
    expect(noConstraintFields.constraintsAndExclusions).toBe("");
    expect(
      formatDraftBriefMarkdown(noConstraint, [], noConstraintText)
    ).not.toContain("## Constraints & Exclusions");
    expect(
      formatEditableBriefMarkdown(noConstraint, noConstraintFields, [], noConstraintText)
    ).not.toContain("## Constraints & Exclusions");
  });

  it("skips logo ownership warning for requested logo deliverables and keeps features Missing when only negated", async () => {
    const tuitionText =
      "Hi, I need a logo and a 3 page website for my tuition center. My budget is $1,200. Please finish it quickly. I don't want a blog.";
    const analysis = await analyzeRequest({
      text: tuitionText,
      disableAi: true,
    });
    assertExactQuotes(tuitionText, analysis.items);

    expect(
      analysis.items.some(
        (i) =>
          i.status === "unclear" &&
          i.title === "Unclear deliverable ownership: brand assets/logo"
      )
    ).toBe(false);
    expect(
      analysis.items.some(
        (i) =>
          i.status === "confirmed" &&
          i.category === "deliverable" &&
          /logo/i.test(i.title)
      )
    ).toBe(true);
    expect(
      analysis.items.some(
        (i) =>
          i.status === "missing" &&
          i.title === "Required site features & integrations"
      )
    ).toBe(true);
    expect(
      analysis.items.some(
        (i) =>
          i.status === "confirmed" &&
          i.category === "constraint" &&
          i.title === "Client excluded: blog" &&
          i.quote === "don't want a blog"
      )
    ).toBe(true);

    // Creation / request logo phrases must not trigger ownership warning
    for (const phrase of [
      "We want a logo for our shop.",
      "Please design a logo and website.",
      "Can you create a logo for us?",
      "Please make a logo for my cafe.",
      "We need a website and a new logo.",
    ]) {
      const a = await analyzeRequest({ text: phrase, disableAi: true });
      assertExactQuotes(phrase, a.items);
      expect(
        a.items.some(
          (i) =>
            i.status === "unclear" &&
            i.title === "Unclear deliverable ownership: brand assets/logo"
        )
      ).toBe(false);
    }

    // Ambiguous logo mentions without a creation or supply verb keep ownership warning
    for (const phrase of [
      "We need a website. Logo.",
      "We need a website with the logo.",
      "We need a website with my logo.",
      "We need a website with our logo.",
    ]) {
      const a = await analyzeRequest({ text: phrase, disableAi: true });
      assertExactQuotes(phrase, a.items);
      expect(
        a.items.some(
          (i) =>
            i.status === "unclear" &&
            i.title === "Unclear deliverable ownership: brand assets/logo"
        )
      ).toBe(true);
    }

    // Other negated feature phrasings keep "Required site features & integrations" Missing
    for (const phrase of [
      "I need a 3 page website. No blog.",
      "I need a 3 page website without a blog.",
    ]) {
      const a = await analyzeRequest({ text: phrase, disableAi: true });
      assertExactQuotes(phrase, a.items);
      expect(
        a.items.some(
          (i) =>
            i.status === "missing" &&
            i.title === "Required site features & integrations"
        )
      ).toBe(true);
    }

    // Non-negated confirmed feature still settles "Required site features & integrations"
    const withFeatureText =
      "I need a 3 page website. I don't want a blog. I need a contact form.";
    const withFeature = await analyzeRequest({
      text: withFeatureText,
      disableAi: true,
    });
    assertExactQuotes(withFeatureText, withFeature.items);
    expect(
      withFeature.items.some(
        (i) =>
          i.status === "missing" &&
          i.title === "Required site features & integrations"
      )
    ).toBe(false);
  });
});
