export interface HistoryTestCase {
  id: string;
  description: string;
  originalText: string;
  replies: string[];
}

export const HISTORY_TEST_CASES: HistoryTestCase[] = [
  {
    id: "unclear-website-multi-reply",
    description:
      "Vague website request resolved incrementally across two client replies",
    originalText:
      "Hi! We need a modern website for our studio with a contact form. We need it quickly and want something affordable.",
    replies: [
      "We need 5 pages and the budget is $3,500. Target launch is June 10.",
      "We will provide the photos in PNG format by May 20, built on Webflow with 2 rounds of revisions.",
    ],
  },
  {
    id: "conflict-brief-with-reply",
    description:
      "Brief containing contradicting statements followed by a scope reply",
    originalText:
      "I need a 5 page website for my bakery. Actually it should have 10 pages. Our budget is $500. We can pay up to $2,000 if needed.",
    replies: [
      "Also please include a contact form and customer login.",
    ],
  },
  {
    id: "tamil-mixed-reply",
    description:
      "Tamil request updated with a mixed Tamil and English reply preserving UTF-8 quotes",
    originalText:
      "எனக்கு ஒரு வெப்சைட் வேண்டும். சீக்கிரம் வேண்டும்.",
    replies: [
      "பட்ஜெட் ₹25,000. 5 pages வேண்டும்.",
    ],
  },
];
