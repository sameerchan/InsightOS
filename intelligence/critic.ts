import { isFeedback } from "../research/types.ts";
import type {
  Doc,
  Finding,
  Report,
  Answer,
  Source,
  Correction,
} from "./types.ts";
export const isLead = (s: Source) =>
  [
    "web",
    "ads",
    "reddit",
    "discover",
    "reviews",
    "social",
    "app_lookup",
    "site_links",
  ].includes(s.channel);
export const origin = (s: Source) =>
  s.url
    ? new URL(s.url).hostname.toLowerCase().replace(/^www\./, "")
    : s.source.trim().toLowerCase();
const textKey = (t: string) =>
  t
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[!?,;:.…]+(?=\s|$)/gu, "")
    .replace(/\s+/g, " ")
    .trim();
const boilerplate =
  /^(?:accept (?:all|cookies)|reject all|cookie (?:preferences|settings|policy)|manage cookies|sign (?:up|in)|log in|skip to (?:main )?content|privacy policy|terms of (?:use|service)|all rights reserved|subscribe to our newsletter|please unsubscribe from our newsletter to stop these marketing emails)[.! ]*$/i;
function chrome(line: string) {
  return (
    boilerplate.test(line) ||
    (/^(?:we|this (?:site|website)) use[s]? cookies\b/i.test(line) &&
      line.length < 240 &&
      !/\b(price|refund|delivery|charged|problem)\b/i.test(line))
  );
}
function canonical(s: string) {
  const url = new URL(s);
  url.hostname = url.hostname.replace(/^www\./, "");
  for (const k of [...url.searchParams.keys()])
    if (/^(utm_|gclid|fbclid)/i.test(k)) url.searchParams.delete(k);
  url.searchParams.sort();
  url.hash = "";
  return url.href.replace(/\/$/, "");
}
export type Exclusion = {
  source: Source;
  reason: string;
  kept?: number;
  sample: string;
  restore?: Correction;
  canInclude?: boolean;
};
export function prepare(docs: Doc[]) {
  const removed: Exclusion[] = [],
    clean: Doc[] = [];
  const bodies = new Map<string, number>(),
    urls = new Map<string, number>();
  const weight = (d: Doc) => (isFeedback(d.channel) ? 0 : isLead(d) ? 2 : 1);
  let trimmed = 0;
  // Keep feedback ahead of syndicated excerpts, never count copies as corroboration.
  for (const d of [...docs].sort(
    (a, b) => weight(a) - weight(b) || b.id - a.id,
  )) {
    const { body, delta, correction, ...source } = d;
    if (correction?.excluded) {
      const { excluded, ...restore } = correction;
      removed.push({
        source,
        restore,
        reason: "Excluded by reviewer",
        sample: body.slice(0, 160),
      });
      continue;
    }
    const lines = body
      .split("\n")
      .filter((line) => correction?.include || !chrome(line.trim()));
    trimmed += body.split("\n").length - lines.length;
    const text = lines.join("\n").trim();
    const key = textKey(text);
    const url = d.url && !isFeedback(d.channel) ? canonical(d.url) : "";
    const kept = bodies.get(key) ?? (url ? urls.get(url) : undefined);
    if (!/[\p{L}\p{N}]/u.test(key) || kept !== undefined) {
      removed.push({
        source,
        canInclude: !text && /[\p{L}\p{N}]/u.test(body),
        reason:
          kept === undefined
            ? "No usable text"
            : bodies.has(key)
              ? "Repeated wording"
              : "Repeated page",
        kept,
        sample: body.slice(0, 160),
      });
      continue;
    }
    bodies.set(key, d.id);
    if (url) urls.set(url, d.id);
    clean.push({ ...d, body: text });
  }
  return { clean, removed, trimmed };
}
export function critique(
  findings: Finding[],
  removed: Exclusion[],
  trimmed: number,
  skipped: number,
) {
  const notes: string[] = [];
  const direct = findings.filter((f) => isFeedback(f.source.channel));
  const leads = findings.filter((f) => isLead(f.source)).length;
  if (!direct.length)
    notes.push(
      "No direct customer feedback. Collect customer accounts before recommending a change.",
    );
  if (leads)
    notes.push(
      "Search results are leads only. They cannot raise priority scores or supply direct answers.",
    );
  if (
    direct.length > 1 &&
    new Set(direct.map((f) => origin(f.source))).size === 1
  )
    notes.push(
      "All customer notes have one source label. Check for repeated submissions or collect another perspective.",
    );
  const dated = direct.filter(f=>Number.isFinite(Date.parse(f.source.published)));
  if (dated.length && !dated.some(f=>Date.parse(f.source.published)>=Date.now()-30*86400000))
    notes.push("No dated feedback in the last 30 days. This sample may describe historical rather than current issues.");
  const suggested = direct.filter(f=>f.suggestion).length;
  if (suggested) notes.push(suggested + " possible theme corrections are available for human confirmation. Unconfirmed suggestions are excluded from learned labels.");
  const weak = findings.filter(
    (f) =>
      f.theme === "Needs review" ||
      ["uncertain", "mixed"].includes(f.sentiment),
  ).length;
  if (weak)
    notes.push(
      "Check the wording of " +
        weak +
        (weak === 1 ? " record" : " records") +
        " with unclear themes or mixed or uncertain sentiment.",
    );
  if (direct.some((f) => f.language && f.language !== "en" && f.language !== "unknown"))
    notes.push(
      "Non-English feedback uses multilingual semantic matching. Sentiment uses a rating-trained model for Spanish, French, German, Italian and Dutch; other languages use explicit cues or abstain.",
    );
  if (direct.some((f) => f.language === "unknown"))
    notes.push("Some writing systems need translation or manual review.");
  const learned = direct.filter((f) => f.learnedFrom?.length).length;
  if (learned)
    notes.push(
      learned +
        " labels learned from similar human-reviewed notes. Verify and correct if needed.",
    );
  if (skipped)
    notes.push(
      skipped +
        " records were outside the analysis window. Totals describe this sample only.",
    );
  const suggestions = new Map<string, number>();
  for (const f of direct.filter((f) => f.theme === "Needs review")) {
    const words = f.quote.toLowerCase().match(/[a-z]{4,}/g) ?? [];
    for (const term of new Set(
      words
        .slice(0, -1)
        .map((word, i) => word + " " + words[i + 1])
        .filter(
          (term) =>
            !/\b(?:with|this|that|have|from|they|your|about|there|their|when|what|were|will|been|just|very|would|could|should|really|because)\b/.test(
              term,
            ),
        ),
    ))
      suggestions.set(term, (suggestions.get(term) ?? 0) + 1);
  }
  for (const [term, count] of [...suggestions]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5))
    notes.push(
      "Emerging phrase to review: " +
        term +
        " (" +
        count +
        " unresolved notes).",
    );
  return { notes, removed, trimmed, leads };
}
// Require monetary context for the exact number that the extractor chose.
export function monetaryAnswer(answer: string, passage: string) {
  if (/^free$/i.test(answer.trim()))
    return !/\b(?:not free|free trial|free shipping)\b/i.test(passage);
  const numbers = answer.match(/\d+(?:[.,]\d+)*/g);
  if (!numbers?.length) return false;
  const amounts = passage.matchAll(
    /(?:[$£€₹¥₩]|\b(?:USD|EUR|GBP|INR|JPY|CAD|AUD|SGD|BRL|AED)\b)\s*(\d+(?:[.,]\d+)*)|(\d+(?:[.,]\d+)*)\s*(?:[$£€₹¥₩]|(?:dollars?|euros?|pounds?|rupees?|yen|USD|EUR|GBP|INR|JPY|CAD|AUD|SGD|BRL|AED)\b)/gi,
  );
  const supported = new Set(Array.from(amounts, (m) => m[1] ?? m[2]));
  return numbers.every((n) => supported.has(n));
}
export const isPrice = (question: string) =>
  /\b(costs?|prices?|pricing|fees?|priced|how much(?! (?:time|longer|storage|space)))\b/i.test(
    question,
  );
export function matchesScope(question: string, passage: string) {
  const q = question.toLowerCase(),
    p = passage.toLowerCase();
  // Reject absent named subjects in price queries, including custom product names.
  if (isPrice(question)) {
    const terms = q.match(/[\p{L}\d-]+/gu) ?? [];
    const ignore = new Set(
      "what how which much many is are will would do does did it a an the for of per to with my in this our their on and your plan tier package subscription cost costs priced price pricing fee fees rate amount pay charge charges annual annually yearly year weekly week monthly month".split(
        " ",
      ),
    );
    const words = new Set(p.match(/[\p{L}\d-]+/gu));
    if (terms.some((t) => !ignore.has(t) && !words.has(t))) return false;
  }
  const periods = [
    /\b(annually|annual|yearly|per year|a year)\b/,
    /\b(monthly|per month|a month)\b/,
    /\b(weekly|per week|a week)\b/,
  ];
  for (const re of periods) if (re.test(q) && !re.test(p)) return false;
  const scope =
    q.match(
      /\b(?:enterprise|premium|basic|free|starter|plus|pro|standard|professional|business|ultimate|team|20\d\d)\b/g,
    ) || [];
  for (const word of scope)
    if (!new RegExp("\\b" + word + "\\b").test(p)) return false;
  const plan = q.match(/\b([\p{L}\d-]+) (?:plan|tier|package)\b/u)?.[1];
  if (
    plan &&
    ![
      "monthly",
      "annual",
      "weekly",
      "yearly",
      "a",
      "the",
      "this",
      "that",
      "our",
      "their",
      "which",
      "each",
      "your",
      "my",
      "per",
      "subscription",
    ].includes(plan) &&
    !p.split(/\s+/).includes(plan)
  )
    return false;
  return true;
}
export function verdict(
  question: string,
  hits: Answer["hits"],
  candidates: { answer: string; citation: number; weight: number }[],
): Answer {
  const result: Answer = { question, hits, answer: "" };
  const sorted = candidates
    .filter((c) =>
      hits.some(
        (h) =>
          h.source.id === c.citation &&
          !isLead(h.source) &&
          h.quote.includes(c.answer),
      ),
    )
    .sort((a, b) => b.weight - a.weight);
  if (!sorted.length)
    return {
      ...result,
      reason:
        "No supported answer found. Check the wording, time period and sources.",
    };
  const values = new Set(
    sorted.map((c) => c.answer.toLowerCase().replace(/\s+/g, " ").trim()),
  );
  if (values.size > 1)
    return {
      ...result,
      reason:
        "Sources suggest different answers. Compare the excerpts before choosing a value.",
      conflicts: sorted.map(({ citation, answer }) => ({ citation, answer })),
    };
  return { ...result, answer: sorted[0].answer, citation: sorted[0].citation };
}
export function retain(
  previous: Report | undefined,
  next: Report,
  decisions: Record<string, string>,
) {
  if (
    !previous ||
    previous.model !== next.model ||
    previous.metric !== next.metric ||
    previous.goal !== next.goal
  )
    return {};
  return Object.fromEntries(
    next.topics.flatMap((topic) => {
      const before = previous.topics.find((t) => t.name === topic.name);
      const signature = (report: Report, ids: number[]) =>
        JSON.stringify(
          [...ids]
            .sort((a, b) => a - b)
            .map((id) => [
              id,
              report.findings.find((f) => f.source.id === id)?.sentiment,
            ]),
        );
      if (
        !before ||
        !decisions[topic.name] ||
        before.action !== topic.action ||
        signature(previous, before.ids) !== signature(next, topic.ids)
      )
        return [];
      return [[topic.name, decisions[topic.name]]];
    }),
  );
}
