export type Rival = { name: string; url: string; notes: string };
export type Space = {
  id: string;
  name: string;
  industry: string;
  goal: string;
  metric: string;
  url: string;
  rivals: Rival[];
  trial: boolean;
  stages: string[];
  experiments?: Experiment[];
};
export type Experiment = {
  id: string;
  version: number;
  theme: string;
  brief: number;
  notes: number;
  negative: number;
  metric: string;
  hypothesis: string;
  owner: string;
  review: string;
  baseline: number;
  target: number;
  started?: number;
  outcome?: {
    date: number;
    result?: number;
    decision: "Adopt" | "Iterate" | "Stop";
    reason: string;
  };
};
export function metTarget(test: Experiment, result: number) {
  return test.target > test.baseline
    ? result >= test.target
    : result <= test.target;
}
export function stage(test: Experiment) {
  return test.outcome?.decision ?? (test.started ? "Testing" : "Planned");
}
export type User = { id: string; name: string; email: string };
export type Session = { user: User; spaces: Space[]; active: string };
export const ideas = [
  {
    title: "Show delivery costs before checkout",
    theme: "Pricing",
    score: 92,
    reason:
      "18 shoppers mention surprise fees. A competing store displays delivery estimates on the product page.",
    test: "Compare a shipping estimate beside the price with the current checkout. Watch margin per order.",
    proof: "Exit survey · 18 responses / Storefront review · 2 pages",
  },
  {
    title: "Make sizing easier to compare",
    theme: "Experience",
    score: 78,
    reason: "12 recent returns mention inconsistent sizing across collections.",
    test: "Add a fit guide to one collection and compare size-related returns.",
    proof: "Returns log · 12 notes",
  },
  {
    title: "Pilot a replenishment reminder",
    theme: "Retention",
    score: 65,
    reason:
      "9 repeat buyers asked when their usual items would be back in stock.",
    test: "Offer an opt-in restock alert on three popular products. Track repeat purchases.",
    proof: "Support inbox · 9 requests",
  },
];
export const phases = ["Review", "Testing", "Adopted", "On hold"];
export const trial: Omit<Space, "id"> = {
  name: "Field Supply",
  industry: "Online retail",
  url: "",
  goal: "Increase checkout completion",
  metric: "Checkout conversion",
  trial: true,
  stages: ideas.map(() => phases[0]),
  rivals: [
    {
      name: "Birch Goods",
      url: "",
      notes: "Introduced shipping estimates on product pages.",
    },
    {
      name: "Northline",
      url: "",
      notes: "Added size comparisons to the summer collection.",
    },
    {
      name: "Cove Studio",
      url: "",
      notes: "Launched email alerts for restocked items.",
    },
  ],
};
