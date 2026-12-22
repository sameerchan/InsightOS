import { embed, tone, extract, multilingualEmbed, multilingualTone } from "./runtime.ts";
import type { Doc, Chunk, Finding, Topic, Report, Answer } from "./types.ts";
import {
  detectLanguage,
  multilingualLabels,
  multilingualCue,
  modelSentimentLanguages,
  genericPraise,
  issueClauses,
  clauseLabels,
  explicitTone,
  negativeFor,
} from "./issues.ts";
import { algorithm } from "./models.ts";
import { prepareLearning } from "./learning.ts";
import { planPrices, productOffers, feeRates, isFeedback } from "../research/types.ts";

import {
  critique,
  prepare,
  origin,
  isLead,
  verdict,
  matchesScope,
  isPrice,
  monetaryAnswer,
} from "./critic.ts";
const themes = [
  [
    "Pricing & value",
    "The product is too expensive. Fees, billing, discounts, charges and pricing plans.",
    "Show the total cost earlier and compare with the current offer.",
  ],
  [
    "Delivery & waiting",
    "Slow shipping, delayed delivery, appointment availability, waiting time or long queues.",
    "Test a clearer time estimate at the point of commitment.",
  ],
  [
    "Quality & reliability",
    "The product broke, failed or crashed. Poor quality, errors, defects and reliability problems.",
    "Test a quality check on the most common failure.",
  ],
  [
    "Support & service",
    "Customer service, staff, help desk, response time and problems reaching support.",
    "Test a clearer support handoff and measure repeat contacts.",
  ],
  [
    "Purchase & access",
    "Problems with checkout, payment, login, sign up, registration or getting started.",
    "Observe the first transaction and test a shorter flow.",
  ],
  [
    "Product capabilities",
    "Missing features, integrations, options, functionality and product capabilities.",
    "Prototype the requested capability with a small group before building it.",
  ],
  [
    "Retention & switching",
    "Renewals, cancellation, churn, switching to another provider, repeat purchases.",
    "Interview lost and returning customers before testing a retention offer.",
  ],
  [
    "Acquisition & positioning",
    "Advertising, brand messaging, marketing campaigns, awareness and audience targeting.",
    "Compare two messages for the same audience and measure qualified interest.",
  ],
  ["Privacy & trust", "Customer concern about personal data collection, permissions, privacy, transparency and unauthorized access.", "Review the permission request and test clearer consent explanations with customers."],
] as const;
const round = (n: number) => Math.round(n * 100) / 100;
const dot = (a: number[], b: number[]) =>
  a.reduce((s, x, i) => s + x * b[i], 0);
// Fall back to service examples when the broad anchors miss the issue.
const services: [number, string][] = [
  [1, "Waiting for hours in line or waiting too long for an appointment."],
  [1, "They cancelled the appointment or booking without notice."],
  [3, "Nobody returned my calls or replied to my emails."],
  [2, "My order was completely wrong. The food arrived cold."],
  [2, "The machine stopped working. Equipment failure or breakdown."],
  [
    4,
    "Access for wheelchair users, accessibility barriers and accessible reservations.",
  ],
  [4, "Account registration and email address requirements."],
  [2, "Incorrect results, defective products, missing order items, or the product fails to complete a task."],
  [5, "Poor product experience, distracting interface, too many steps, required features and frustrating workflow restrictions."],
  [5, "The product does not meet my needs and I want the old feature, more options or better content."],
  [4, "Easy or difficult ordering, reordering, setting up an account or completing a purchase."],
];
const anchors = () =>
  embed([...themes.map((t) => t[1]), ...services.map((s) => s[1])]);
const names: string[] = themes.map((t) => t[0]);
let centers: ReturnType<typeof anchors> | undefined;
let multilingualCenters: ReturnType<typeof anchors> | undefined;
const foreignAnchors = () => multilingualCenters ??= multilingualEmbed([...themes.map(t=>t[1]),...services.map(s=>s[1])]).catch(e=>{multilingualCenters=undefined;throw e});
function chunks(body: string) {
  const parts: string[] = [];
  for (let start = 0; start < body.length; ) {
    const limit = Math.min(body.length, start + 620);
    const boundary = body.lastIndexOf(" ", limit);
    const end =
      limit < body.length && boundary > start + 400 ? boundary : limit;
    const part = body.slice(start, end).trim();
    if (part) parts.push(part);
    if (end === body.length) break;
    start = end - 60;
  }
  return parts;
}
export function rank(
  findings: Finding[],
  fit: number[],
  metric: string,
  customFit = new Map<string, number>(),
) {
  const topics: Topic[] = [];
  const allNotes = findings.filter(f => isFeedback(f.source.channel));
  const direct = findings.filter(
    (f) =>
      isFeedback(f.source.channel) &&
      f.theme !== "Needs review" &&
      f.theme !== "General feedback",
  );
  const labels = new Set(
    direct.flatMap((f) => [f.theme, ...(f.secondaryThemes ?? [])]),
  );
  for (const name of labels) {
    const i = names.indexOf(name);
    const group = direct.filter(
      (f) => f.theme === name || f.secondaryThemes?.includes(name),
    );
    const complaints = group.filter((f) => negativeFor(f, name));
    const negative = complaints.length;
    const diversity = new Set(group.map((f) => origin(f.source))).size;
    const repeated = new Set(complaints.map((f) => origin(f.source))).size >= 2;
    const support =
      diversity >= 2 ? diversity + " source labels" : "One source label";
    const goalFit = round(Math.max(0, fit[i] ?? customFit.get(name) ?? 0));
    const age = (f: Finding) => {
      const date = Date.parse(f.source.published);
      return Number.isFinite(date) ? Math.exp(-Math.max(0, Date.now() - date) / (120 * 86400000)) : 0.5;
    };
    const score = Math.round(25 * group.length / Math.max(1, allNotes.length) +
      30 * negative / Math.max(1, allNotes.length) + 15 * negative / group.length +
      10 * (1 - Math.exp(-diversity)) + 10 * goalFit +
      10 * group.reduce((n,f) => n + age(f), 0) / group.length);
    const proposal = negative >= 2 ? specificProposal(name, complaints, metric) ??
      (themes[i]?.[2] ?? "Design a limited comparison for " + name + ".") + " Measure " + metric + " against a baseline." : undefined;
    const action =
      repeated && themes[i]
        ? themes[i][2] + " Track " + metric + "."
        : repeated
          ? "Review these complaints and design a test for " + metric + "."
          : negative
            ? "Verify the problem with another customer before choosing a test."
            : "Check whether this theme is a strength or a problem in follow-up interviews.";
    topics.push({
      name,
      ids: group.map((f) => f.source.id),
      support,
      goalFit,
      negative,
      action,
      proposal,
      score,
    });
  }
  return topics.sort((a, b) => b.score - a.score);
}
function specificProposal(theme: string, complaints: Finding[], metric: string) {
  const patterns: [string, RegExp, string][] = [
    ["Quality & reliability", /\b(?:automations?|automated messages?|replies|flows?|notifications?|links?)\b/i, "Test an execution and delivery diagnostic on the affected automated flows. Measure successful eligible sends / expected sends, with duplicate sends and repeat support contacts as guardrails."],
    ["Quality & reliability", /\b(?:crash\w*|error\w*|bug\w*|glitch\w*)\b/i, "Instrument the reported error path and test a fix with affected users. Measure successful task completions / attempts and repeated errors."],
    ["Purchase & access", /\b(?:account|sign.?in|log.?in|setup|verif\w*)\b/i, "Test guided account setup and error recovery. Measure completed setups / attempts, time to completion and repeat help requests."],
    ["Support & service", /\b(?:no response|support|calls|agent|human|help)\b/i, "Test a clearer escalation path with the affected customers. Measure first-contact resolution, time to resolution and repeat contacts."],
    ["Pricing & value", /\b(?:paywall|charges?|billing|pricing|fees|refund)\b/i, "Test showing plan limits and total charges before purchase. Measure informed conversion, billing contacts and refunds."],
    ["Delivery & waiting", /\b(?:delivery|shipping|waiting|appointment|booking)\b/i, "Test proactive status updates at the reported delay. Measure on-time completion, waiting time and status inquiries."],
  ];
  for (const [name, pattern, proposal] of patterns) {
    if (name !== theme) continue;
    const matching = complaints.filter(f => pattern.test(f.aspects?.find(a => a.theme === theme)?.quote ?? f.quote));
    if (matching.length >= 2) return proposal + " Evidence " + matching.slice(0, 4).map(f => "#" + f.source.id).join(", ") + ". Confirm baseline and " + metric + " with the business.";
  }
}
export async function analyze(
  docs: Doc[],
  goal: string,
  metric: string,
  skipped = 0,
  progress = (s: string) => {},
  examples: { id: number; body: string; theme: string }[] = [],
  business?: { name: string; website?: string; industry?: string },
) {
  const start = Date.now(),
    vectors: Chunk[] = [],
    findings: Finding[] = [];
  const { clean, removed, trimmed } = prepare(docs);
  const duplicates = removed.filter((r) => r.kept !== undefined).length;
  const anchorsList = await (centers ??= anchors().catch((e) => {
    centers = undefined;
    throw e;
  }));
  const profile = business ? inferIndustry(clean, business) : undefined;
  const [context] = await embed([goal + " " + metric + (profile && goal === "Improve customer experience" ? " " + profile.industry : "")]);
  const training = [
    ...new Map(
      [
        ...examples,
        ...clean
          .filter(
            (d) =>
              isFeedback(d.channel) &&
              d.correction?.theme &&
              !d.correction.excluded &&
              d.correction.theme !== "Needs review" &&
              d.correction.theme !== "General feedback",
          )
          .map((d) => ({
            id: d.id,
            body: d.body,
            theme: d.correction!.theme!,
          })),
      ].map((e) => [e.id, e]),
    ).values(),
  ];
  const englishLearning = await prepareLearning(training,embed);
  let foreignLearning: Awaited<ReturnType<typeof prepareLearning>> | undefined;
  for (const [i, doc] of clean.entries()) {
    progress("Analyzing record " + (i + 1) + " of " + clean.length);
    const { body, delta, correction, ...source } = doc;
    const language = isFeedback(source.channel) ? detectLanguage(body) : "en";
    const multilingual = language !== "en" && language !== "unknown";
    const encode = multilingual ? multilingualEmbed : embed;
    const docAnchors = multilingual ? await foreignAnchors() : anchorsList;
    const segments = chunks(body);
    if (source.channel === "pricing") {
      const lines = body.split("\n");
      const starts = lines.flatMap((line, i) =>
        /^(?:Agency|Business) [SML]$/i.test(line.trim()) ? [i] : [],
      );
      for (const [i, at] of starts.entries())
        segments.push(
          lines
            .slice(at, starts[i + 1] ?? lines.length)
            .join("\n")
            .slice(0, 620),
        );
    }
    if (!segments.length) continue;
    const embeddings = await encode(segments);
    let best = -1,
      topic = 0,
      part = 0;
    function match(v: number[], p: number) {
      docAnchors.forEach((a, t) => {
        const sim = dot(v, a);
        if (sim > best) {
          best = sim;
          topic = t < themes.length ? t : services[t - themes.length][0];
          part = p;
        }
      });
    }
    embeddings.forEach((v, p) => {
      vectors.push({ source, quote: segments[p], vector: v, multilingual });
      match(v, p);
    });
    let quote = segments[part];
    let sentiment = "unrated";
    const aspects: NonNullable<Finding["aspects"]> = [];
    const clauses = isFeedback(source.channel) ? issueClauses(body) : [];
    const issueScores = new Map<string, number>();
    const issueMentions = new Map<string,number>();
    if (isFeedback(source.channel)) {
      const allTones: string[] = [];
      for (const [index, clause] of (clauses.length ? clauses : [body]).entries()) {
        const value = language === "unknown" ? "uncertain" : multilingual
          ? multilingualCue(clause) ?? (modelSentimentLanguages.has(language) ? await multilingualTone(clause) : "uncertain")
          : explicitTone(clause) ?? await tone(clause);
        allTones.push(value);
        const labels = language === "unknown" ? [] : multilingual ? multilingualLabels(clause) : clauseLabels(clause);
        if (multilingual && !labels.length && ["negative","mixed","uncertain"].includes(value) && clause.length>=18) {
          const [vector]=await encode([clause]);
          const similarities=names.map((name,t)=>({name,score:Math.max(dot(vector,docAnchors[t]),...services.flatMap((s,j)=>s[0]===t?[dot(vector,docAnchors[themes.length+j])]:[]))})).sort((a,b)=>b.score-a.score);
          if (similarities[0].score>=0.42&&similarities[0].score-similarities[1].score>=0.05) labels.push(similarities[0].name);
        }
        for (const [priority, theme] of labels.entries()) {
          const prior = aspects.find(a => a.theme === theme);
          // Each distinct customer counts once per aspect. Keep the most actionable evidence.
          if (!prior) aspects.push({ theme, sentiment: value, quote: clause.slice(0, 620) });
          else if (value === "negative" && prior.sentiment !== "negative") Object.assign(prior, {sentiment: value, quote: clause.slice(0, 620)});
          const score = (value === "negative" ? 3 : value === "mixed" ? 2 : 1) + (priority === 0 ? 1 : 0) + (index < 2 ? 0.7 : 0);
          issueScores.set(theme, Math.max(issueScores.get(theme)??0,score));
          issueMentions.set(theme,(issueMentions.get(theme)??0)+1);
        }
      }
      const negative = allTones.filter(t => t === "negative").length,
        positive = allTones.filter(t => t === "positive").length;
      sentiment = language === "unknown" ? "uncertain" : negative > 0 && positive > 0 && negative <= positive ? "mixed" : negative ? "negative" : positive ? "positive" : allTones.includes("mixed") ? "mixed" : allTones.includes("uncertain") ? "uncertain" : "neutral";
      const score=(name:string)=>(issueScores.get(name)??0)+Math.min(1.5,0.5*((issueMentions.get(name)??1)-1));
      aspects.sort((a,b)=>score(b.theme)-score(a.theme));
      if (aspects[0]) quote = aspects[0].quote;
      // Use the negative clause for semantic fallback when it lacks an explicit issue label.
      else if (negative && clauses.length > 1) {
        const focused = allTones.indexOf("negative");
        if (clauses[focused]) {
          best = -1;
          match((await encode([clauses[focused]]))[0], part);
          quote = clauses[focused].slice(0, 620);
        }
      }
    }
    let inferred = aspects[0]?.theme ?? (best >= (multilingual?0.48:0.29) ? names[topic] : "Needs review");
    const generalPraise=genericPraise(body)||(sentiment==="positive"&&!aspects.length&&best<0.38);
    let learnedFrom: number[] | undefined;
    let suggestion: Finding["suggestion"];
    if (
      isFeedback(source.channel) &&
      !correction?.theme &&
      !generalPraise &&
      language !== "unknown" &&
      training.length >= 2
    ) {
      const learning = multilingual ? (foreignLearning ??= await prepareLearning(training,multilingualEmbed,true)) : englishLearning;
      const predicted=await learning.predict(source.id,body,inferred,!!aspects.length);
      if (predicted.theme && !correction?.rejectedThemes?.includes(predicted.theme)) {inferred=predicted.theme;learnedFrom=predicted.learnedFrom;}
      if(predicted.suggestion&&!correction?.rejectedThemes?.includes(predicted.suggestion.theme))suggestion=predicted.suggestion;
    }
    findings.push({
      source,
      quote,
      correction,
      theme:
        correction?.theme ??
        (generalPraise
          ? "General feedback"
          : language === "unknown"
            ? "Needs review"
            : inferred),
      secondaryThemes:
        correction?.theme || language === "unknown" ? [] : aspects.map(a=>a.theme).filter(t=>t!==inferred),
      aspects: correction?.theme ? [{theme: correction.theme, sentiment: correction.sentiment ?? sentiment, quote}] : aspects.map(a => correction?.sentiment && a.theme === inferred ? {...a, sentiment: correction.sentiment} : a),
      language,
      learnedFrom,
      suggestion,
      similarity: round(best),
      sentiment: correction?.sentiment ?? sentiment,
    });
  }
  // Similarity is advisory: separate reviewers can describe the same problem independently.
  const duplicateCandidates: {
    first: number;
    second: number;
    similarity: number;
  }[] = [];
  const reviewed = vectors.filter((v) => isFeedback(v.source.channel));
  for (let i = 0; i < reviewed.length && duplicateCandidates.length < 20; i++) {
    const a = reviewed[i];
    if (a.quote.length < 25) continue;
    for (let j = i + 1; j < reviewed.length; j++) {
      const b = reviewed[j];
      if (a.source.id === b.source.id || b.quote.length < 25 || !!a.multilingual !== !!b.multilingual) continue;
      const sim = dot(a.vector, b.vector);
      if (
        sim >= 0.92 &&
        !duplicateCandidates.some(
          (p) => p.first === a.source.id && p.second === b.source.id,
        )
      ) {
        duplicateCandidates.push({
          first: a.source.id,
          second: b.source.id,
          similarity: round(sim),
        });
        if (duplicateCandidates.length >= 20) break;
      }
    }
  }
  const custom = [
    ...new Set(
      findings
        .flatMap((f) => [f.theme, ...(f.secondaryThemes ?? [])])
        .filter(
          (n) =>
            !names.includes(n) &&
            n !== "Needs review" &&
            n !== "General feedback",
        ),
    ),
  ];
  const customVectors = custom.length ? await embed(custom) : [];
  const topics = rank(
    findings,
    anchorsList.map((a) => dot(a, context)),
    metric,
    new Map(custom.map((n, i) => [n, dot(customVectors[i], context)])),
  );
  const comparisons = clean
    .filter((d) => ["site", "pricing", "features"].includes(d.channel))
    .map(({ body, delta, ...source }) => {
      const plans = source.channel === "pricing" ? planPrices(body) : [];
      return {source, plans, offers:productOffers(body), fees:source.channel==="pricing"?feeRates(body):[], prices: plans.map(p => `${p.plan}: ${p.currency} ${p.amount} (${p.billing})`), change: delta, summary: body.slice(0, 360)};
    });
  const report: Report = {
    audit: {
      ...critique(findings, removed, trimmed, skipped),
      duplicateCandidates,
    },
    topics,
    findings,
    comparisons,
    passages: vectors.length,
    skipped,
    duplicates,
    goal,
    metric,
    elapsed: Date.now() - start,
    model: algorithm,
    profile,
    learning: [englishLearning.stats,...(foreignLearning?[foreignLearning.stats]:[])],
  };
  return { report, vectors };
}
function inferIndustry(docs: Doc[], business: {name: string; website?: string; industry?: string}): Report["profile"] {
  if (business.industry && business.industry !== "General business") return {industry: business.industry, ids:[], provisional:false};
  const brand = business.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const host = URL.parse(business.website ?? "")?.hostname.replace(/^www\./, "");
  const official = docs.filter(d => {
    const domain = URL.parse(d.url)?.hostname.replace(/^www\./, "");
    return domain && (host ? domain === host || domain.endsWith("."+host) : domain.split(".")[0] === brand) && !isFeedback(d.channel);
  });
  const categories: [string, RegExp][] = [
    ["Software and business automation", /\b(?:software|automation|automated|platform|SaaS|API|integrations?)\b/i],
    ["Retail and e-commerce", /\b(?:retail|shopping|storefront|furniture|shop online|e-commerce|eyewear|eyeglasses|sunglasses|fashion)\b/i],
    ["Education and learning", /\b(?:language learning|learn languages?|learning platform|online courses?|education|language lessons?|e-learning)\b/i],
    ["Health and fitness", /\b(?:fitness|workouts?|exercise|training plans?|activity tracker)\b/i],
    ["Travel and hospitality", /\b(?:hotel|travel|accommodation|lodging|vacation rentals?|stay|reservations)\b/i],
    ["Food and dining", /\b(?:restaurant|food delivery|cafe|catering|dining)\b/i],
    ["Financial services", /\b(?:banking|insurance|financial services|investment|credit card)\b/i],
    ["Healthcare services", /\b(?:healthcare|medical|clinic|patient care|hospital)\b/i],
    ["Professional services", /\b(?:consulting|accounting|legal services|professional services)\b/i],
  ];
  const ranked = categories.map(([industry, pattern])=>({industry, evidence:official.filter(d=>pattern.test(d.title+" "+d.body))})).sort((a,b)=>b.evidence.length-a.evidence.length);
  const top = ranked[0];
  if (!top.evidence.length || top.evidence.length === ranked[1].evidence.length) return undefined;
  return {industry:top.industry,ids:top.evidence.slice(0,5).map(d=>d.id),provisional:top.evidence.every(isLead)};
}
export async function ask(
  question: string,
  chunks: Chunk[],
  businesses: string[] = [],
): Promise<Answer> {
  const named = businesses.filter(
    (name) => name && question.toLowerCase().includes(name.toLowerCase()),
  );
  const domains = [
    ...new Set(
      chunks
        .filter((c) => !isFeedback(c.source.channel) && c.source.url)
        .map(
          (c) =>
            new URL(c.source.url).hostname
              .split(".")
              .find((part) => part !== "www" && part !== "help") ?? "",
        ),
    ),
  ].filter(
    (name) =>
      name.length > 2 &&
      new RegExp("\\b" + name.replace(/[^a-z0-9]/gi, "") + "\\b", "i").test(
        question,
      ),
  );
  const scoped = [...named, ...domains];
  const feedbackQuestion =
    /\b(?:reviews?|complaints?|feedback|experiences?|complain|say|reported)\b/i.test(
      question,
    ) && !isPrice(question);
  if (
    feedbackQuestion &&
    (!named.length || named.every((name) => name === businesses[0]))
  )
    chunks = chunks.filter((c) => isFeedback(c.source.channel));
  else if (scoped.length) {
    chunks = chunks.filter(
      (c) =>
        !isFeedback(c.source.channel) &&
        c.source.url &&
        scoped.some((name) =>
          new URL(c.source.url).hostname
            .toLowerCase()
            .split(".")
            .includes(name.toLowerCase().replace(/[^a-z0-9]/g, "")),
        ),
    );
  }
  const complaintTopic=question.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu," ").split(/\s+/).filter(Boolean)
    .filter(word=>!["what","which","why","do","does","are","the","most","common","customer","customers","user","users","complain","complaints","complaint","about","say","of","for","with","at","reported","report","issues","problems","have","there"].includes(word))
    .filter(word=>!named.some(name=>name.toLowerCase().split(/\s+/).includes(word)));
  if(feedbackQuestion&&/\bcomplain\w*\b/i.test(question)&&!complaintTopic.length) {
    const groups=new Map<string,Map<number,Answer["hits"][number]>>();
    for(const c of chunks.filter(c=>isFeedback(c.source.channel))) {
      for(const quote of issueClauses(c.quote).slice(0,12)) {
        const labels=c.multilingual?multilingualLabels(quote):clauseLabels(quote);
        if(!labels.length)continue;
        const language=c.multilingual?detectLanguage(quote):"en";
        const value=c.multilingual?multilingualCue(quote)??(modelSentimentLanguages.has(language)?await multilingualTone(quote):"uncertain"):explicitTone(quote)??await tone(quote);
        if(value!=="negative"&&value!=="mixed")continue;
        for(const name of labels) {
          const group=groups.get(name)??new Map();
          if(!group.has(c.source.id))group.set(c.source.id,{source:c.source,quote:quote.slice(0,420),similarity:0});
          groups.set(name,group);
        }
      }
    }
    const ranked=[...groups.entries()].sort((a,b)=>b[1].size-a[1].size).slice(0,3);
    if(ranked.length){
      const hits:Answer["hits"]=[], lines:string[]=[];
      for(const [theme,group] of ranked){
        const examples=[...group.values()].filter(h=>!hits.some(x=>x.source.id===h.source.id)).slice(0,2);
        if(!examples.length)continue;
        hits.push(...examples);
        lines.push(`• ${theme} — ${group.size} distinct customer notes. ${examples.map(h=>`“${h.quote}” [#${h.source.id}]`).join("; ")}`);
      }
      if(hits.length){
        for(const hit of hits){
          const encode=chunks.find(c=>c.source.id===hit.source.id)?.multilingual?multilingualEmbed:embed;
          const [q,v]=await encode([question,hit.quote]);hit.similarity=round(dot(q,v));
        }
        return {question,answer:"Recurring complaints in the collected sample:\n"+lines.join("\n"),hits,synthesis:true};
      }
    }
  }
  // Explicit plan section for count questions; a section boundary is required.
  const tier = question.match(/\b(?:Agency|Business) [SML]\b/i)?.[0];
  const countedPlan = !tier && /^how many\b/i.test(question) ? question.match(/\b(free|starter|basic|essential|pro|professional|standard|plus|premium|business|advanced|enterprise|platinum)\s+(?:plan|tier)\b/i)?.[1] : undefined;
  if (countedPlan) {
    const heading = new RegExp(`^${countedPlan}(?: (?:plan|tier))?$`,"i");
    const titled = new RegExp(`\\b${countedPlan} (?:plan|tier)\\b`,"i");
    chunks = chunks.flatMap(c=>{
      if (c.source.channel !== "pricing") return [];
      if (titled.test(c.source.title) && !/\b(?:compare|comparison|choose|versus|vs)\b/i.test(c.source.title)) return [c];
      const lines=c.quote.split("\n");
      const start=lines.findIndex(l=>heading.test(l.trim()));
      if(start<0)return [];
      const end=lines.findIndex((l,i)=>i>start&&/^(?:free|starter|basic|essential|pro|professional|standard|plus|premium|business|advanced|enterprise|platinum)(?: plan| tier)?$/i.test(l.trim()));
      return [{...c,quote:lines.slice(start,end<0?undefined:end).join("\n")}];
    });
  }
  if (tier) {
    chunks = chunks.flatMap((c) => {
      const lines = c.quote.split("\n");
      const at = lines.findIndex(
        (line) => line.trim().toLowerCase() === tier.toLowerCase(),
      );
      if (at < 0) return [];
      const end = lines.findIndex(
        (line, i) => i > at && /^(?:Agency|Business) [SML]$/i.test(line.trim()),
      );
      return [
        { ...c, quote: lines.slice(at, end < 0 ? undefined : end).join("\n") },
      ];
    });
  }
  if (!chunks.length)
    return {
      question,
      answer: "",
      hits: [],
      reason: "No matching source or plan section was collected.",
    };
  const [q] = await embed([question]);
  const [foreignQuery] = chunks.some(c=>c.multilingual) ? await multilingualEmbed([question]) : [q];
  const ranked = chunks
    .filter((c) => !isLead(c.source))
    .map(({ source, quote, vector, multilingual }) => ({
      source,
      quote,
      similarity: round(dot(multilingual?foreignQuery:q, vector)),
      scope: matchesScope(question, quote),
    }))
    .sort(
      (a, b) =>
        Number(!!tier && /\b\d+\s+companies\b/i.test(b.quote)) -
          Number(!!tier && /\b\d+\s+companies\b/i.test(a.quote)) ||
        Number(b.scope) - Number(a.scope) ||
        b.similarity - a.similarity,
    );
  const hits: Answer["hits"] = [];
  for (const { scope, ...hit } of ranked) {
    if (!hits.some((h) => h.source.id === hit.source.id)) hits.push(hit);
    if (hits.length === 4) break;
  }
  if (feedbackQuestion && /\b(?:why|what|which|common|summari[sz]e)\b/i.test(question) && !/\b(?:how many|percentage|percent|rate|when)\b/i.test(question)) {
    const relevant = hits.filter(h => h.similarity >= 0.24);
    const terms = question.toLowerCase().match(/[a-z]{4,}/g)?.filter(t => !["what","which","users","customers","complain","about","feedback","reviews","reported","experiences","common","their","have","with"].includes(t)) ?? [];
    const candidates = relevant.flatMap(h => {
      const multilingual = chunks.find(c=>c.source.id===h.source.id)?.multilingual;
      const clauses = issueClauses(h.quote).filter(c => multilingual ? multilingualCue(c)||multilingualLabels(c).length : explicitTone(c)||clauseLabels(c).length);
      return clauses.map(quote=>({...h,quote:quote.slice(0,420),multilingual}));
    });
    const ordered = (await Promise.all(candidates.map(async ({multilingual,...c})=>{
      const [v]=await (multilingual?multilingualEmbed:embed)([c.quote]);
      return {...c,similarity:round(dot(multilingual?foreignQuery:q,v)),match:terms.some(t=>c.quote.toLowerCase().includes(t.slice(0,Math.max(4,t.length-2))))};
    }))).sort((a,b)=>Number(b.match)-Number(a.match)||b.similarity-a.similarity);
    const passages: Answer["hits"] = [];
    for (const {match,...c} of ordered) {
      if (c.similarity < (match ? 0.20 : 0.35) || passages.some(h=>h.source.id===c.source.id)) continue;
      passages.push(c);
      if(passages.length===4)break;
    }
    if (passages.length >= 2) {
      return {question, answer: "Recurring customer accounts in the collected sample:\n" + passages.map(h => `• “${h.quote}” [#${h.source.id}]`).join("\n"), hits: passages, synthesis:true};
    }
  }
  const options = [];
  for (const h of hits) {
    if (
      h.similarity < (tier ? 0.2 : 0.34) ||
      (!/^who\b/i.test(question) && !matchesScope(question, h.quote))
    )
      continue;
    const count =
      tier && /^how many companies\b/i.test(question)
        ? h.quote.match(/\b\d+\s+companies\b/i)?.[0]
        : undefined;
    const units = countedPlan ? question.match(/^how many\s+((?:active\s+)?(?:contacts|users|seats|messages|credits|companies|projects|accounts))\b/i)?.[1] : undefined;
    const planCount = units ? h.quote.match(new RegExp(`\\b\\d[\\d,]*\\s+${units}\\b`,"i"))?.[0] : undefined;
    const payer = /^who pays (?:the )?.*service fee/i.test(question)
      ? h.quote.match(
          /\b(?:the )?(?:traveler|guest|host) pays at checkout\b/i,
        )?.[0]
      : undefined;
    if (count || payer || planCount) {
      options.push({
        answer: count ?? payer ?? planCount!,
        citation: h.source.id,
        weight: 1,
      });
      continue;
    }
    if ((tier && /^how many companies\b/i.test(question)) || countedPlan) continue;
    if (!isPrice(question) && h.similarity < hits[0].similarity - 0.16)
      continue;
    const passages =
      isPrice(question) && !/^who\b/i.test(question)
        ? h.quote
            .split(/(?:\n+|(?<=[.!?;])\s+)/)
            .filter((p) => matchesScope(question, p))
        : [h.quote];
    for (const passage of passages.slice(0, 6)) {
      const result = await extract(question, passage);
      const answer = result.answer.trim();
      if (
        answer &&
        answer.length < 220 &&
        result.score >= 0.14 &&
        (!isPrice(question) ||
          /^who\b/i.test(question) ||
          monetaryAnswer(answer, passage)) &&
        (!/^how many\b/i.test(question) || /\d/.test(answer)) &&
        passage.includes(answer)
      )
        options.push({
          answer,
          citation: h.source.id,
          weight: result.score * h.similarity,
        });
    }
  }
  return verdict(question, hits, options);
}
