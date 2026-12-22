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
  app_lookup: "App Store discovery",
  apple_reviews: "Public App Store reviews",
  public_reviews: "Public structured reviews",
  site_links: "Website link discovery",
};
export type Channel = keyof typeof channels;
export const isFeedback = (channel: Channel | string) =>
  ["upload", "apple_reviews", "public_reviews"].includes(channel);
export const automatedChannels: Channel[] = [
  "app_lookup",
  "apple_reviews",
  "public_reviews",
  "site_links",
];
export type Candidate = {
  name: string;
  url: string;
  evidence: string;
  status: "candidate" | "dismissed";
  independentEvidence?: string;
};
export type AutomationStatus = {
  enabled: boolean;
  status: string;
  cycle: number;
  started: number;
  next: number;
  message: string;
  website: string;
  candidates: Candidate[];
  totalJobs: number;
  finishedJobs: number;
  failedJobs: number;
  emptyJobs: number;
  latestReview?: string;
  reviewSources: number;
  recentReviews: number;
  learned: number;
  corrections: number;
  recommendations: {
    name: string;
    score: number;
    action: string;
    negative: number;
    proposal?: string;
  }[];
};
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
  rating?: number | null;
};
export function priceLines(body: string) {
  const amount =
    /(?:[$£€₹¥₩]|\b(?:USD|EUR|GBP|INR|JPY|CAD|AUD|SGD|BRL|AED)\b)\s*\d|\d\s*(?:[$£€₹¥₩]|(?:USD|EUR|GBP|INR|JPY|CAD|AUD|SGD|BRL|AED)\b)/i;
  return [...new Set(body.split("\n").filter((line) => amount.test(line)))]
    .slice(0, 6)
    .map((line) => line.slice(0, 200));
}
export type PlanPrice = { plan: string; amount: string; currency: string; billing: string; limits: string[]; evidence: string };
export type FeeRate = {plan:string;kind:string;percent:string;condition?:string;evidence:string};
export function feeRates(body:string):FeeRate[] {
  const lines=body.split("\n").map(l=>l.trim()).filter(Boolean);
  const heading=/^(free|starter|basic|standard|pro|professional|plus|premium|premier|all-access|business|agency|enterprise|growth|advanced|essential|personal|team)(?:\s*(?:best value|most popular| plan))?$/i;
  const kind=/^(delivery|pickup|marketing(?: commission)?|payment processing|commission|service fee|platform fee)(?:\s*commission|\s*fee|\s*rate)?$/i;
  const rates:FeeRate[]=[];
  let plan="",start=-1;
  for(const [i,line] of lines.entries()){
    const h=line.match(heading);
    if(h){plan=h[1];start=i;continue;}
    if(/\b(?:FAQs?|frequently asked questions|testimonials|success stories)\b/i.test(line)||i-start>45){plan="";}
    if(!plan)continue;
    const intro=line.match(/^(\d+(?:\.\d+)?)%\s+(?:intro(?:ductory)?|trial) rate\b/i);
    if(intro&&Number(intro[1])<=100)rates.push({plan,kind:"introductory rate",percent:intro[1],condition:line,evidence:line});
    const percent=line.match(/^(\d+(?:\.\d+)?)%$/);
    if(!percent||Number(percent[1])>100)continue;
    const previous=lines[i-1]??"",next=lines[i+1]??"",next2=lines[i+2]??"";
    const label=kind.test(previous)?previous:kind.test(next+" "+next2)?next+" "+next2:kind.test(next)?next:"";
    if(!label)continue;
    const record={plan,kind:label.toLowerCase(),percent:percent[1],evidence:[lines[start],previous,line,next,next2].join("\n")};
    if(!rates.some(r=>r.plan===plan&&r.kind===record.kind&&r.percent===record.percent))rates.push(record);
  }
  return rates.slice(0,30);
}
export type ProductOffer = {name:string;currency:string;amount:string;highAmount?:string;availability?:string};
export const productOfferPrefix = "Structured product offer: ";
export function productOffers(body:string): ProductOffer[] {
  return body.split("\n").flatMap(line=>{
    if(!line.startsWith(productOfferPrefix))return [];
    try {
      const offer=JSON.parse(line.slice(productOfferPrefix.length));
      if(typeof offer.name!=="string"||typeof offer.currency!=="string"||!/^[A-Z]{3}$/.test(offer.currency)||typeof offer.amount!=="string"||!/^\d+(?:\.\d+)?$/.test(offer.amount))return [];
      return [offer as ProductOffer];
    } catch {return []}
  }).slice(0,12);
}
export function planPrices(body: string): PlanPrice[] {
  const lines = body.split("\n").map(l => l.trim()).filter(Boolean);
  const found: PlanPrice[] = [];
  const tier = /^(?:free|starter|basic|standard|pro|professional|plus|premium|business(?: [SML])?|agency(?: [SML])?|enterprise|platinum\+?|team|growth|advanced|essential|personal|individual)(?: plan)?$/i;
  const money = /(?:([A-Z]{2}\$|[A-Z]{3}|[$£€₹¥])\s*([\d,.]+)|([\d,.]+)\s*(USD|EUR|GBP|INR|CAD|AUD|JPY|[$£€₹¥]))/;
  for (const [i,line] of lines.entries()) {
    const amount = line.match(money);
    if (!amount) continue;
    const prior = lines[i-1] ?? "";
    const header = lines.slice(Math.max(0,i-3),i).findLastIndex(l=>tier.test(l));
    const headerIndex = header < 0 ? -1 : Math.max(0,i-3)+header;
    const named = line.match(/^(?:The )?(.{1,35}?)\s+(?:plan|subscription)\s+(?:costs?|is|starts at)/i)?.[1];
    const priceOnly = /^(?:[A-Z]{2}\$|[A-Z]{3}\s*|[$£€₹¥])\s*[\d,.]+(?:\s*(?:USD|EUR|GBP|INR|CAD|AUD|JPY))?(?:\s*(?:\/|per)\s*(?:month|mo|year|yr)\b)?$/i.test(line);
    const name = named ?? (headerIndex >= 0 && priceOnly && !lines.slice(headerIndex+1,i).some(l=>money.test(l)||/^(?:price|plan comparison|features|feature breakdown)$/i.test(l)) ? lines[headerIndex] : undefined);
    if (!name) continue;
    const details = lines.slice(i+1,i+4).filter(l=>/^(?:per month|monthly|per year|yearly|annually|billed|includes \d+%)/i.test(l));
    const context = [line,...details].join(" ");
    const billing = Number((amount[2] ?? amount[3]).replace(/,/g,"")) === 0 ? "free" : /billed yearly|billed annually/i.test(context) ? "yearly billing (monthly equivalent shown)" : /\b(?:per year|yearly|annual(?:ly)?)\b|\/\s*(?:yr|year)\b/i.test(context) ? "yearly" : /(?:per month|\bmonthly)\b|\/\s*(?:mo|month)\b/i.test(context) ? "monthly" : "unknown";
    const rawCurrency = amount[1] ?? amount[4];
    const currency = line.match(/\b(?:USD|EUR|GBP|INR|CAD|AUD|JPY)\b/)?.[0] ?? (rawCurrency === "US$" ? "USD" : rawCurrency);
    const end = lines.findIndex((l,j)=>j>i && tier.test(l) && !(j===i+1 && l.toLowerCase() === name.toLowerCase()));
    const limits = lines.slice(i+1,Math.min(end<0?lines.length:end,i+13)).filter(l => /\b\d[\d,]*\s+(?:(?:Instagram |Facebook |WhatsApp )?accounts?|users?|seats?|DMs?|messages?|contacts?|(?:AI )?credits?|companies|projects?|GB)\b/i.test(l));
    const item = {plan:name,amount:amount[2] ?? amount[3],currency,billing,limits,evidence:[name,prior,line,...details].join("\n")};
    if (!found.some(p => p.plan===name && p.amount===item.amount && p.currency===currency && p.billing===billing)) found.push(item);
    if (found.length >= 20) break;
  }
  return found;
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
  automation?: AutomationStatus;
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
