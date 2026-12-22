import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore, enqueue, persist } from "../research/storage.ts";
import {
  install,
  documents,
  requestRun,
  getState,
} from "../intelligence/store.ts";
import { prepare, retain } from "../intelligence/critic.ts";
import type { Doc } from "../intelligence/types.ts";
import { analyze, ask } from "../intelligence/engine.ts";
import { trial } from "../app/model.ts";
import { planPrices } from "../research/types.ts";
import { productOffers } from "../research/types.ts";
import { extract as extractPage } from "../connectors/pages.ts";
import { prepareLearning } from "../intelligence/learning.ts";
const s = { ...trial, id: "A", trial: false };
test("retail offer extraction preserves names, currency and explicit range without assigning unrelated offers",()=>{
  const page=extractPage(new URL("https://store.example/glasses"),`<title>Glasses</title><script type="application/ld+json">${JSON.stringify({"@graph":[{"@type":"Product",name:"Frame One",offers:{"@type":"AggregateOffer",priceCurrency:"USD",lowPrice:"95",highPrice:"145",availability:"https://schema.org/InStock"}},{"@type":"Offer",name:"Unrelated",priceCurrency:"USD",price:"5"}]})}</script><main>Browse the available glasses and select your preferred frame.</main>`);
  assert.deepEqual(productOffers(page.body),[{name:"Frame One",currency:"USD",amount:"95",highAmount:"145",availability:"InStock"}]);
  assert.deepEqual(planPrices(page.body),[]);
});
test("correction thresholds require multi-class held-out evidence and retain the conservative default for small histories",async()=>{
  const examples=Array.from({length:12},(_,i)=>({id:i+1,body:(i<6?"delivery delayed":"billing charged")+" case "+i,theme:i<6?"Delivery & waiting":"Pricing & value"}));
  const encode=async(texts:string[])=>texts.map(t=>t.includes("delivery")?[1,0]:[0,1]);
  const small=await prepareLearning(examples.slice(0,5),encode);
  assert.equal(small.stats.calibrated,false);
  assert.equal(small.stats.threshold,0.8);
  const learned=await prepareLearning(examples,encode);
  assert.equal(learned.stats.calibrated,true);
  assert.equal(learned.stats.correct,12);
  assert.equal((await learned.predict(50,"delivery delayed again","Needs review",false)).theme,"Delivery & waiting");
});
test("structured pricing recognizes billing conditions without treating example amounts as prices",()=>{
  const plans=planPrices("Business S\nFor teams\nUS$18per month\nBilled yearly, US$216/year\n1 company\nAgency S\nFor agencies\nUS$90per month\nBilled yearly, US$1,080/year\n3 companies\nExample transaction $42");
  assert.deepEqual(plans.map(p=>[p.plan,p.amount,p.currency,p.billing]),[["Business S","18","USD","yearly billing (monthly equivalent shown)"],["Agency S","90","USD","yearly billing (monthly equivalent shown)"]]);
  assert.deepEqual(plans[1].limits,["3 companies"]);
  assert.deepEqual(planPrices("Example order $42\n$36 refund"),[]);
  assert.deepEqual(planPrices("Free\nPro\nPlatinum+\nPrice\n$0\n$19 USD\n$99 USD"),[]);
});
const doc = (body: string) => ({
  body,
  title: "Plans",
  url: "https://example.org/pricing",
  source: "Public page",
});
test("the newest snapshot wins, other workspaces are isolated and deletions purge reports", async () => {
  const db = openStore(true);
  install(db);
  const j = enqueue(db, "A", "pricing", "example.org");
  persist(db, j, [doc("The yearly plan costs $125.")]);
  persist(db, j, [doc("The yearly plan costs $199.")]);
  persist(db, enqueue(db, "B", "pricing", "example.org"), [
    doc("Other space $400"),
  ]);
  const { docs } = documents(db, "A");
  assert.equal(docs.length, 1);
  assert.match(docs[0].body, /199/);
  assert.match(docs[0].delta, /125/);
  assert.equal(requestRun(db, s), "");
  assert.match(requestRun(db, s), /pending/);
  const { report } = await analyze(docs, s.goal, s.metric);
  assert.equal(report.findings[0].sentiment, "unrated");
  assert.equal(report.comparisons[0].prices.length, 1);
  db.prepare(
    "UPDATE intelligence SET report=?,analyzed=revision,status='done' WHERE space='A'",
  ).run(JSON.stringify(report));
  assert.equal(getState(db, s).stale, false);
  assert.equal(getState(db, { ...s, goal: "Different" }).stale, true);
  persist(db, j, [doc("The yearly plan costs $250.")]);
  assert.equal(getState(db, s).stale, true);
  assert.match(requestRun(db, s, "How much?"), /Refresh/);
  db.prepare("DELETE FROM research_jobs WHERE id=?").run(j.id);
  assert.equal(getState(db, s).report, undefined);
  assert.equal(documents(db, "B").docs.length, 1);
  db.close();
});
test("retrieval quotes a real source, excludes duplicates and abstains for an unrelated question", async () => {
  const db = openStore(true);
  install(db);
  for (const name of ["first", "second"])
    persist(db, enqueue(db, "A", "upload", name), [
      { ...doc("The subscription costs 30 dollars monthly."), url: "" },
    ]);
  persist(db, enqueue(db, "A", "reviews", "reviews"), [
    doc("Delivery was terrible and slow."),
  ]);
  const { vectors, report } = await analyze(
    documents(db, "A").docs,
    s.goal,
    s.metric,
  );
  assert.equal(report.duplicates, 1);
  assert.equal(report.findings.length, 2);
  assert.equal(
    report.findings.find((f) => f.source.channel === "reviews")?.sentiment,
    "unrated",
  );
  const got = await ask("How much does the subscription cost?", vectors);
  assert.match(got.answer, /30/);
  assert.ok(
    got.hits
      .find((h) => h.source.id === got.citation)
      ?.quote.includes(got.answer),
  );
  assert.equal(
    (await ask("What is the capital of Brazil?", vectors)).answer,
    "",
  );
  db.close();
});
const note = (
  id: number,
  body: string,
  channel: Doc["channel"] = "upload",
): Doc => ({
  id,
  body,
  channel,
  source: "Customer",
  url: channel === "upload" ? "" : "https://example.org/" + id,
  title: "Example",
  published: "",
  seen: 0,
  delta: "",
});
test("non-English issue clauses preserve original evidence and use language-aware inference",async()=>{
  const {report}=await analyze([note(1,"Le service client est horrible. La livraison est en retard."),note(2,"Der Kundenservice ist sehr schlecht. Die Lieferung ist nicht angekommen."),note(3,"ऐप काम नहीं करता। ग्राहक सेवा खराब है।")],s.goal,s.metric);
  for(const [id,language] of [[1,"fr"],[2,"de"],[3,"hi"]] as const){
    const f=report.findings.find(x=>x.source.id===id)!;
    assert.equal(f.language,language);
    assert.equal(f.sentiment,"negative");
    assert.ok(f.aspects?.some(a=>a.theme==="Support & service"));
  }
});
test("aspect sentiment distinguishes reliability failures from positive support and generates grounded drafts",async()=>{
  const {report,vectors}=await analyze([
    note(1,"The automated replies never send. Customer support was excellent."),
    note(2,"The automation stopped working and messages were not sent."),
  ],s.goal,s.metric);
  const first=report.findings.find(f=>f.source.id===1)!;
  assert.equal(first.aspects?.find(a=>a.theme==="Quality & reliability")?.sentiment,"negative");
  assert.equal(first.aspects?.find(a=>a.theme==="Support & service")?.sentiment,"positive");
  assert.equal(report.topics.find(t=>t.name==="Support & service")?.negative,0);
  assert.match(report.topics.find(t=>t.name==="Quality & reliability")?.proposal??"",/eligible sends/);
  const answer=await ask("Why do customers complain about automated messages?",vectors);
  assert.equal(answer.synthesis,true);
  assert.equal(new Set(answer.hits.map(h=>h.source.id)).size,2);
  const broad=await ask("What do customers complain about Acorn?",vectors,["Acorn"]);
  assert.equal(broad.synthesis,true);
  assert.match(broad.answer,/Quality & reliability/);
});
test("copies prefer feedback and cleanup preserves amounts, negation and real login complaints", () => {
  const records = [
    note(2, "Bad delivery!!!", "web"),
    note(1, "Bad delivery."),
    note(3, "We use cookies to improve your experience."),
    note(4, "Sign in\nI cannot sign in."),
    note(5, "Paid $10.05."),
    note(6, "Paid $10.15."),
    note(7, "Not bad delivery"),
    {
      ...note(8, "More details", "web"),
      url: "https://example.org/info?utm_source=news",
    },
    {
      ...note(9, "Different snippet", "ads"),
      url: "https://www.example.org/info#top",
    },
  ];
  const a = prepare(records);
  assert.deepEqual(a, prepare(records.reverse()));
  assert.equal(a.removed.find((r) => r.source.id === 2)?.kept, 1);
  assert.equal(a.removed.find((r) => r.source.id === 8)?.kept, 9);
  assert.equal(a.clean.find((d) => d.id === 4)?.body, "I cannot sign in.");
  assert.equal(a.trimmed, 2);
  assert.equal(a.clean.length, 6);
});
test("search volume cannot create a priority, answer a question or trigger an experiment", async () => {
  const leads = Array.from({ length: 5 }, (_, i) =>
    note(
      i + 1,
      "See pricing plans, fees and discounted plans at vendor " + i,
      "web",
    ),
  );
  const { report, vectors } = await analyze(
    [...leads, note(6, "My payment was declined. Terrible checkout!")],
    s.goal,
    s.metric,
  );
  assert.equal(report.audit?.leads, 5);
  assert.equal(report.topics.length, 1);
  assert.deepEqual(report.topics[0].ids, [6]);
  assert.doesNotMatch(report.topics[0].action, /Track /);
  assert.deepEqual(
    (await ask("What pricing plans are available?", vectors)).hits.map(
      (h) => h.source.id,
    ),
    [6],
  );
});
test("rejects incompatible tiers, brands and time periods, exposes competing values", async () => {
  const { vectors } = await analyze(
    [
      note(1, "The Pro plan costs 35 dollars monthly."),
      note(2, "The Pro plan costs 90 dollars monthly."),
    ],
    s.goal,
    s.metric,
  );
  for (const q of [
    "How much does the Enterprise plan cost?",
    "How much does the Basic plan cost?",
    "How much does the Pro plan cost annually?",
    "How much does Acme Pro cost?",
  ]) {
    const a = await ask(q, vectors);
    assert.equal(a.answer, "");
    assert.equal(a.conflicts, undefined);
  }
  const limits = await analyze(
    [note(1, "The Pro plan includes 5 seats.")],
    s.goal,
    s.metric,
  );
  assert.equal(
    (await ask("How much does the Pro plan cost?", limits.vectors)).answer,
    "",
  );
  const a = await ask("How much does the Pro plan cost?", vectors);
  assert.equal(a.answer, "");
  assert.deepEqual(a.conflicts?.map((c) => c.citation).sort(), [1, 2]);
});
test("retains middle passages, supports offline services and recognizes mixed feedback", async () => {
  const pad = "Background information. ".repeat(480);
  const { report, vectors } = await analyze(
    [
      note(1, pad + "The venue is named Northgate Hall. " + pad),
      note(2, "The tax consultant did not return my calls."),
      note(3, "Our booking was cancelled with no notice."),
      note(4, "Delivery was quick but the order was completely wrong."),
    ],
    s.goal,
    s.metric,
  );
  assert.ok(vectors.some((v) => v.quote.includes("Northgate Hall")));
  const get = (id: number) => report.findings.find((f) => f.source.id === id);
  assert.equal(get(2)?.theme, "Support & service");
  assert.equal(get(3)?.theme, "Delivery & waiting");
  assert.equal(get(4)?.theme, "Quality & reliability");
  assert.equal(get(4)?.sentiment, "mixed");
});
test("a bulk upload does not evict another source from the analysis window", () => {
  const db = openStore(true);
  install(db);
  persist(db, enqueue(db, "A", "site", "example.org"), [
    doc("Our opening hours"),
  ]);
  persist(
    db,
    enqueue(db, "A", "upload", "bulk"),
    Array.from({ length: 260 }, (_, i) => ({ ...doc("note " + i), url: "" })),
  );
  const { docs, skipped } = documents(db, "A");
  assert.equal(skipped, 11);
  assert.equal(docs.length, 250);
  assert.ok(docs.some((d) => d.channel === "site"));
  db.close();
});
test("reviewed themes survive only unchanged evidence, corrections stay local and reversible", async () => {
  const db = openStore(true);
  install(db);
  const job = enqueue(db, "A", "upload", "customer");
  persist(db, job, [note(1, "My haircut was uneven.")]);
  const original = documents(db, "A").docs;
  const { report } = await analyze(original, s.goal, s.metric);
  requestRun(db, s);
  db.prepare(
    "UPDATE intelligence SET report=?,status='done',created=7,analyzed=revision WHERE space='A'",
  ).run(JSON.stringify(report));
  const id = original[0].id;
  assert.match(
    requestRun(db, s, "", {
      id: id + 1,
      created: 7,
      correction: { excluded: true },
    }),
    /Refresh/,
  );
  assert.equal(
    requestRun(db, s, "", {
      id,
      created: 7,
      correction: { theme: "Salon technique", sentiment: "negative" },
    }),
    "",
  );
  const corrected = documents(db, "A").docs;
  const next = (await analyze(corrected, s.goal, s.metric)).report;
  assert.equal(next.topics[0].name, "Salon technique");
  const decisions = { "Salon technique": "Investigate" };
  assert.deepEqual(retain(next, next, decisions), decisions);
  assert.deepEqual(retain(next, { ...next, goal: "Other" }, decisions), {});
  assert.deepEqual(
    retain(
      next,
      {
        ...next,
        findings: next.findings.map((f) => ({ ...f, sentiment: "positive" })),
      },
      decisions,
    ),
    {},
  );
  const hidden = prepare([
    {
      ...corrected[0],
      correction: { ...corrected[0].correction, excluded: true },
    },
  ]);
  assert.equal(hidden.clean.length, 0);
  assert.deepEqual(hidden.removed[0].restore, corrected[0].correction);
  db.prepare("DELETE FROM research_jobs WHERE id=?").run(job.id);
  assert.equal(db.prepare("SELECT * FROM evidence_reviews").all().length, 0);
  db.close();
});
test("stage six scopes named companies, specific plans and multiple issues", async () => {
  const { report, vectors } = await analyze(
    [
      {
        ...note(
          1,
          "Business S\n1 company\nAgency S\n3 companies\nBulk pricing",
          "pricing",
        ),
        url: "https://competitor.example/pricing",
      },
      note(2, "The app crashes and customer support never responds."),
    ],
    s.goal,
    s.metric,
  );
  assert.ok(
    report.findings
      .find((f) => f.source.id === 2)
      ?.secondaryThemes?.includes("Support & service"),
  );
  assert.equal(
    (
      await ask(
        "How many active contacts does the Primary Free plan include?",
        vectors,
        ["Primary", "Competitor"],
      )
    ).answer,
    "",
  );
  assert.match(
    (
      await ask(
        "How many companies are included in Competitor Agency S?",
        vectors,
        ["Competitor"],
      )
    ).answer,
    /3 companies/,
  );
});
test("batch corrections reject all changes if any record is outside the report", async () => {
  const db = openStore(true);
  install(db);
  persist(db, enqueue(db, "A", "upload", "notes.csv"), [
    { ...doc("The app crashes."), url: "" },
  ]);
  requestRun(db, s);
  const { report } = await analyze(documents(db, "A").docs, s.goal, s.metric);
  db.prepare(
    "UPDATE intelligence SET report=?,created=10,analyzed=revision,status='done' WHERE space='A'",
  ).run(JSON.stringify(report));
  const id = report.findings[0].source.id;
  assert.match(
    requestRun(db, s, "", [
      { id, created: 10, correction: { theme: "Custom" } },
      { id: 999, created: 10, correction: { theme: "Custom" } },
    ]),
    /Refresh/,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM evidence_reviews").get()?.n,
    0,
  );
  assert.equal(
    requestRun(db, s, "", [
      { id, created: 10, correction: { theme: "Custom" } },
    ]),
    "",
  );
  db.close();
});
