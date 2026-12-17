export const channels = {
  site: "Website",
  pricing: "Pricing",
  features: "Features",
  discover: "Competitor discovery",
  reviews: "Review search",
  reddit: "Reddit",
  social: "Social posts",
  ads: "Ad research",
  web: "Web search",
  upload: "Imported feedback",
};
export type Channel = keyof typeof channels;
export type Job = {
  id: number;
  space: string;
  channel: Channel;
  target: string;
  interval: number;
  due: number;
  status: string;
  checked: number;
  message: string;
};
export type Observation = {
  url: string;
  title: string;
  body: string;
  source: string;
  published?: string;
};
export function priceLines(body: string) {
  const amount =
    /(?:[$£€₹¥₩]|\b(?:USD|EUR|GBP|INR|JPY|CAD|AUD|SGD|BRL|AED)\b)\s*\d|\d\s*(?:[$£€₹¥₩]|(?:USD|EUR|GBP|INR|JPY|CAD|AUD|SGD|BRL|AED)\b)/i;
  return [...new Set(body.split("\n").filter((line) => amount.test(line)))]
    .slice(0, 6)
    .map((line) => line.slice(0, 200));
}
export type RecordRow = Observation & {
  id: number;
  job: number;
  channel: Channel;
  seen: number;
  last: number;
  delta: string;
};
export type Feed = {
  jobs: Job[];
  items: RecordRow[];
  total: number;
  feedback: number;
  online: boolean;
};
export function safeURL(value: string) {
  const u = new URL(value);
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.port ||
    value.length > 2000
  )
    throw Error(
      "Use a public HTTP or HTTPS URL without credentials or a custom port.",
    );
  u.hash = "";
  return u;
}
