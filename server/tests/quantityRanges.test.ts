import { describe, expect, it } from "vitest";
import { analyzeRequest } from "../pipeline.ts";

describe("Range & Bound Quantity Handling", () => {
  it("flags '5-10 page' as unclear scope and keeps website, budget, and launch date confirmed", async () => {
    const text =
      "I need a 5-10 page website for my school. Budget is $500 to $800. Launch by April 2.";
    const analysis = await analyzeRequest({ text, disableAi: true });

    const confirmed = analysis.items.filter((i) => i.status === "confirmed");
    const unclear = analysis.items.filter((i) => i.status === "unclear");

    // No confirmed item should have quote "10 page" or be an Explicit quantity
    expect(
      confirmed.some((i) => i.quote?.toLowerCase() === "10 page")
    ).toBe(false);
    expect(
      confirmed.some((i) => i.title.startsWith("Explicit quantity:"))
    ).toBe(false);

    // Keeps website deliverable, budget, and date items confirmed
    expect(
      confirmed.some(
        (i) => i.category === "deliverable" && i.quote === "website"
      )
    ).toBe(true);
    expect(
      confirmed.some(
        (i) => i.category === "budget" && i.quote?.includes("$500 to $800")
      )
    ).toBe(true);
    expect(
      confirmed.some(
        (i) => i.category === "date" && i.quote?.includes("April 2")
      )
    ).toBe(true);

    // Produces ONE unclear scope item for the full "5-10 page" phrase
    const scopeUnclear = unclear.filter((i) => i.category === "scope");
    expect(scopeUnclear).toHaveLength(1);
    expect(scopeUnclear[0]).toMatchObject({
      status: "unclear",
      category: "scope",
      title: "Quantity given as a range or estimate: 5-10 page",
      quote: "5-10 page",
      note: "Client gave a range or estimate, not an exact number.",
      question:
        "You mentioned 5-10 page. Which exact number should I plan and quote for?",
      priority: 1,
    });

    // Exact offset integrity for every confirmed & unclear item
    for (const item of [...confirmed, ...unclear]) {
      expect(typeof item.start).toBe("number");
      expect(typeof item.end).toBe("number");
      expect(text.slice(item.start!, item.end!)).toBe(item.quote);
    }
  });

  it("treats all quantity range and bound phrases as unclear (never confirmed exact quantity)", async () => {
    const cases: Array<{ phrase: string; text: string }> = [
      // Ranges
      { phrase: "5-10 pages", text: "We need 5-10 pages for our company site." },
      { phrase: "5–10 pages", text: "We need 5–10 pages for our company site." },
      { phrase: "5 to 10 pages", text: "We need 5 to 10 pages for our site." },
      {
        phrase: "five or six pages",
        text: "We probably need five or six pages on the site.",
      },
      {
        phrase: "between 5 and 10 pages",
        text: "We need between 5 and 10 pages built.",
      },
      {
        phrase: "2-3 revisions",
        text: "Please include 2-3 revisions in the quote.",
      },
      // Bounds & estimates
      { phrase: "up to 10 pages", text: "Build up to 10 pages for our website." },
      { phrase: "at most 10 pages", text: "We need at most 10 pages total." },
      { phrase: "at least 5 pages", text: "We need at least 5 pages launched." },
      { phrase: "minimum 5 pages", text: "The website needs minimum 5 pages." },
      { phrase: "around 10 pages", text: "We need around 10 pages designed." },
      { phrase: "about 10 pages", text: "We need about 10 pages for launch." },
      {
        phrase: "approximately 10 pages",
        text: "Expect approximately 10 pages in v1.",
      },
      { phrase: "maybe 10 pages", text: "We need maybe 10 pages for the site." },
      { phrase: "10+ pages", text: "Our portal requires 10+ pages." },
      // Other counted nouns
      {
        phrase: "up to 5 logos",
        text: "Please design up to 5 logos for our brand.",
      },
      {
        phrase: "3-5 screens",
        text: "The mobile app MVP needs 3-5 screens.",
      },
      {
        phrase: "4 to 6 blog posts",
        text: "We need 4 to 6 blog posts written.",
      },
      {
        phrase: "around 3 videos",
        text: "Edit around 3 videos for social launch.",
      },
    ];

    for (const { phrase, text } of cases) {
      const analysis = await analyzeRequest({ text, disableAi: true });
      const confirmed = analysis.items.filter((i) => i.status === "confirmed");
      const unclear = analysis.items.filter((i) => i.status === "unclear");

      expect(
        confirmed.some((i) => i.title.startsWith("Explicit quantity:")),
        `Unexpected confirmed Explicit quantity for "${phrase}"`
      ).toBe(false);

      const rangeItem = unclear.find(
        (i) => i.category === "scope" && i.quote === phrase
      );
      expect(
        rangeItem,
        `Expected unclear scope item with quote "${phrase}"`
      ).toBeDefined();
      expect(rangeItem?.priority).toBe(1);
      expect(rangeItem?.note).toBe(
        "Client gave a range or estimate, not an exact number."
      );
      expect(rangeItem?.question).toBe(
        `You mentioned ${phrase}. Which exact number should I plan and quote for?`
      );

      for (const item of [...confirmed, ...unclear]) {
        expect(typeof item.start).toBe("number");
        expect(typeof item.end).toBe("number");
        expect(text.slice(item.start!, item.end!)).toBe(item.quote);
      }
    }
  });

  it("preserves exact quantities as confirmed Explicit quantity items", async () => {
    const exactCases: Array<{ text: string; expectedQuote: string }> = [
      {
        text: "I want a website with 6 pages",
        expectedQuote: "6 pages",
      },
      {
        text: "I need a 5 page website for our clinic",
        expectedQuote: "5 page",
      },
      {
        text: "Please design a site with 10 pages",
        expectedQuote: "10 pages",
      },
      {
        text: "We need three logos for our brand refresh",
        expectedQuote: "three logos",
      },
    ];

    for (const { text, expectedQuote } of exactCases) {
      const analysis = await analyzeRequest({ text, disableAi: true });
      const confirmedQty = analysis.items.filter(
        (i) =>
          i.status === "confirmed" &&
          i.category === "scope" &&
          i.title.startsWith("Explicit quantity:")
      );

      expect(confirmedQty).toHaveLength(1);
      expect(confirmedQty[0].quote).toBe(expectedQuote);
      expect(text.slice(confirmedQty[0].start!, confirmedQty[0].end!)).toBe(
        expectedQuote
      );

      const rangeUnclear = analysis.items.filter(
        (i) =>
          i.status === "unclear" &&
          i.title.startsWith("Quantity given as a range or estimate:")
      );
      expect(rangeUnclear).toHaveLength(0);
    }
  });
});
