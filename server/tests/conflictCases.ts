import type { ConflictKind } from "../../shared/schema.ts";

export interface ConflictCase {
  id: string;
  expectedKind: ConflictKind;
  text: string;
}

export interface CleanCase {
  id: string;
  text: string;
}

// 15 seeded conflict cases: 6 quantity, 4 deadline, 3 budget, 2 scope
export const SEEDED_CONFLICT_CASES: ConflictCase[] = [
  // 6 Quantity conflicts
  {
    id: "qty-pages",
    expectedKind: "quantity",
    text: "We need a 5-page website for our clinic. Actually, we decided we need 8 pages in total.",
  },
  {
    id: "qty-revisions",
    expectedKind: "quantity",
    text: "Please include 2 rounds of revisions per milestone. Earlier our team agreed on 4 revisions instead.",
  },
  {
    id: "qty-logos-and-concepts",
    expectedKind: "quantity",
    text: "We want 3 logo options to review. On second thought, please deliver 6 logos so our board can vote.",
  },
  {
    id: "qty-screens",
    expectedKind: "quantity",
    text: "The mobile app MVP needs 10 screens designed. Also please make sure all 15 screens are ready for beta.",
  },
  {
    id: "qty-posts",
    expectedKind: "quantity",
    text: "Looking for 4 blog posts this month. Actually can we switch the batch to 8 blog posts?",
  },
  {
    id: "qty-video-duration-normalized",
    expectedKind: "quantity",
    text: "Edit a 30 seconds promo video for Instagram. Make sure the promo runs 2 minutes to cover every feature.",
  },

  // 4 Deadline conflicts
  {
    id: "dl-calendar-dates",
    expectedKind: "deadline",
    text: "We need to launch by June 15. Please deliver the final site before July 1.",
  },
  {
    id: "dl-weekdays",
    expectedKind: "deadline",
    text: "The landing page is due by Monday. We must go live before Friday for our campaign.",
  },
  {
    id: "dl-durations",
    expectedKind: "deadline",
    text: "Please deliver the draft within 3 days. The project timeline needs to be completed within 2 weeks.",
  },
  {
    id: "dl-iso-vs-month",
    expectedKind: "deadline",
    text: "Target launch is due 2026-08-01. Everything needs to ship by September 10, 2026.",
  },

  // 3 Budget conflicts
  {
    id: "bgt-usd",
    expectedKind: "budget",
    text: "Our total budget is $2,000 for the redesign. We cannot spend more than $4,500 maximum.",
  },
  {
    id: "bgt-gbp-k",
    expectedKind: "budget",
    text: "I can pay £1.5k for the logo work. The budget cap for branding is £3,000.",
  },
  {
    id: "bgt-inr-lakh",
    expectedKind: "budget",
    text: "Our website budget is up to Rs 50,000. We can spend up to 1.5 lakh for the full build.",
  },

  // 2 Scope conflicts
  {
    id: "scp-landing-vs-blog",
    expectedKind: "scope",
    text: "We only need a simple one-page landing page. We also need a full blog and appointment booking system.",
  },
  {
    id: "scp-logo-vs-guidelines",
    expectedKind: "scope",
    text: "Right now we just want a clean logo mark. We also want to add packaging design and social media banners.",
  },
];

// 15 clean requests (must produce ZERO false alarms)
export const CLEAN_REQUEST_CASES: CleanCase[] = [
  {
    id: "clean-range-hyphen",
    text: "We need 5-10 pages for our company website. Please include a contact form.",
  },
  {
    id: "clean-range-to",
    text: "Expect around 5 to 10 pages once we finalize the sitemap. Budget is $4,000.",
  },
  {
    id: "clean-range-words",
    text: "We probably need five or six pages with clean typography. Timeline is by June 20.",
  },
  {
    id: "clean-range-revisions-and-budget",
    text: "Please include 2-3 revisions in the quote. Our budget is $2,000-$3,000.",
  },
  {
    id: "clean-range-budget-k",
    text: "We expect the app to cost $5k to $8k. Target launch is within 4 to 6 weeks.",
  },
  {
    id: "clean-repeated-identical-pages",
    text: "We need 5 pages for our clinic site. Make sure all 5 pages share the same footer.",
  },
  {
    id: "clean-repeated-identical-budget-k",
    text: "Our approved budget is $3,000. We cannot spend more than $3k on v1.",
  },
  {
    id: "clean-repeated-identical-date",
    text: "Launch deadline is June 15. Please deliver the final build by Jun 15.",
  },
  {
    id: "clean-equivalent-duration-units",
    text: "The promo video should be 120 seconds long. Keep the cut right at 2 minutes.",
  },
  {
    id: "clean-equivalent-deadline-duration",
    text: "We need delivery within 2 weeks. Please finish the work in 14 days.",
  },
  {
    id: "clean-only-and-also-deadline",
    text: "We only need a landing page. Also, my deadline is Friday.",
  },
  {
    id: "clean-casual-just-and-also",
    text: "Just wanted to check your availability next week. We also need a contact form on the site.",
  },
  {
    id: "clean-non-deadline-weekday",
    text: "Our team meets every Monday to review drafts. The final website is due by Friday.",
  },
  {
    id: "clean-non-budget-numbers",
    text: "We have 10 team members in Berlin and 25 customers waiting. Total budget is $5,000.",
  },
  {
    id: "clean-different-units",
    text: "Build a 5-page website with 3 sections per page and 2 videos embedded.",
  },
];
