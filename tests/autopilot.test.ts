import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore, feed, enqueue, persist, claim } from "../research/storage.ts";
import { install, documents, learningExamples } from "../intelligence/store.ts";
import {
  tickAutopilot,
  controlAutopilot,
  chooseWebsite,
  competitorCandidates,
  comparisonNames,
} from "../research/autopilot.ts";
import {
  decodeAppleReviews,
  matchApps,
  extractPublicReviews,
  extractAppleListing,
  extractSiteLinks,
  extractGooglePlayReviews,
} from "../connectors/public-feedback.ts";
import { processNext } from "../workers/pipeline.ts";
import { analyze } from "../intelligence/engine.ts";
import { trial, type Space } from "../app/model.ts";
import type { Observation, Job } from "../research/types.ts";

const mock = (
  url: string,
  title: string,
  body: string,
  source = "Test source",
): Observation => ({ url, title, body, source });
const workspace: Space = {
  ...trial,
  id: "autotest",
  name: "Acorn",
  industry: "General business",
  url: "",
  goal: "Improve customer experience",
  metric: "Customer satisfaction",
  rivals: [],
  trial: false,
};

test("app identity, public review text and structured review subject are checked", () => {
  const entries = [
    {
      trackId: 1,
      trackName: "Acorn",
      sellerName: "Acorn Inc.",
      sellerUrl: "https://acorn.example",
    },
    {
      trackId: 2,
      trackName: "Acorn",
      sellerName: "Unrelated",
      sellerUrl: "https://other.example",
    },
  ];
  const apps = matchApps(entries, "Acorn");
  assert.equal(apps.length, 1);
  assert.equal(
    decodeAppleReviews(
      [{ id: { label: "12" }, content: { label: "The checkout failed." } }],
      1,
    ).length,
    1,
  );
  assert.equal(
    decodeAppleReviews([{ id: { label: "x" }, title: { label: "Preview" } }], 1)
      .length,
    0,
  );
  const listing = extractAppleListing(
    new URL("https://apps.apple.com/us/app/acorn/id1?see-all=reviews"),
    '<div><div><div class="title-and-rating-container"><div class="multiline-clamp">Review title</div></div><div class="review-header"><time datetime="2026-01-01"></time>Private author</div></div><div class="content"><div class="truncate-wrapper">Checkout failed every time.<button>More</button></div></div></div>',
  );
  assert.equal(listing[0].body, "Checkout failed every time.");
  assert.equal(listing[0].published, "2026-01-01");
  const html =
    '<script type="application/ld+json">' +
    JSON.stringify({
      "@type": "Product",
      name: "Acorn",
      review: [
        { "@type": "Review", reviewBody: "The checkout kept failing twice." },
        {
          "@type": "Review",
          itemReviewed: { name: "Other" },
          reviewBody: "The other product was terrible.",
        },
      ],
    }) +
    "</script>";
  const rows = extractPublicReviews(
    new URL("https://reviews.example/acorn"),
    html,
    "Acorn",
  );
  assert.equal(rows.length, 1);
  assert.match(rows[0].body, /checkout/);
  assert.equal(
    extractPublicReviews(
      new URL("https://reviews.example/acorn"),
      html,
      "OtherBrand",
    ).length,
    0,
  );
  assert.equal(
    chooseWebsite(
      "Acorn",
      [
        mock("https://acorn.example", "Acorn", "Official site"),
        mock("https://acorn.test", "Acorn", "Other result"),
      ],
      "",
      [],
    ),
    "",
  );
  assert.equal(
    competitorCandidates(
      "Acorn",
      "https://acorn.example",
      [
        mock("https://g2.com", "G2 Acorn alternatives", "Comparison"),
        mock(
          "https://birch.example/acorn",
          "Birch vs Acorn",
          "Alternative to Acorn",
        ),
      ],
      [],
    ).length,
    1,
  );
});
test("storefront title suffixes are accepted only for the intended product and publisher",()=>{
  const rows=matchApps([
    {trackId:1,trackName:"Acorn: Learn and grow",sellerName:"Acorn Inc."},
    {trackId:2,trackName:"Acorn - Merchant",sellerName:"Acorn Inc."},
    {trackId:4,trackName:"Acorn - Business Manager",sellerName:"Acorn Inc."},
    {trackId:3,trackName:"Acorn: Learn and grow",sellerName:"Not Acorn Inc."},
  ],"Acorn");
  assert.equal(rows.length,1);
  const url=new URL("https://play.google.com/store/apps/details?id=com.acorn&hl=en&gl=US");
  const html=`<h1>Acorn: Learn and grow</h1><a href="/store/apps/dev?id=123">Acorn</a><div><header data-review-id="d8325e2b-a29e-496f"><span aria-label="Rated 2 stars out of five stars"></span><span class="bp9Aid">December 10, 2026</span><span>Private reviewer</span></header><div class="h3YV2d">The lessons frequently crash.</div><div>Developer response: Thank you.</div></div>`;
  const reviews=extractGooglePlayReviews(url,html,"Acorn");
  assert.equal(reviews.length,1);
  assert.equal(reviews[0].body,"The lessons frequently crash.");
  assert.equal(reviews[0].published,"2026-12-10");
  assert.equal(reviews[0].rating,2);
  assert.equal(extractGooglePlayReviews(url,html.replace('>Acorn</a>','>Other publisher</a>'),"Acorn").length,0);
});
test("competitor discovery resolves named merchants, rather than their comparison publishers",()=>{
  const rows=[mock("https://directory.example/acorn-competitors","Acorn alternatives - Directory","## Top alternatives\n### Value-focused online shopping\n### Birch\n### Cedar\nCompare Acorn with Birch and Cedar."),mock("https://birch.example/","Birch online store","Shop at Birch"),mock("https://birch.com/","Birch online store","Shop at Birch"),mock("https://cedar.example/","Cedar products","Cedar official store")];
  assert.deepEqual(comparisonNames("Acorn",rows),["Birch","Cedar"]);
  assert.deepEqual(competitorCandidates("Acorn","https://acorn.example",rows,[]).map(c=>c.name),["birch.com","cedar.example"]);
});
test("name-only pipeline builds jobs, collects real feedback types, queues analysis and repeats idempotently", async () => {
  const db = openStore(true);
  install(db);
  db.exec("CREATE TABLE spaces(id TEXT PRIMARY KEY, body TEXT)");
  db.prepare("INSERT INTO spaces VALUES(?,?)").run(
    workspace.id,
    JSON.stringify(workspace),
  );
  controlAutopilot(db, workspace.id, "start");
  const start = Date.now();
  const mockCollect = async (j: Job): Promise<Observation[]> => {
    if (j.channel === "app_lookup")
      return matchApps(
        [
          {
            trackId: 10,
            trackName: "Acorn",
            sellerName: "Acorn Corp",
            sellerUrl: "https://acorn.example",
          },
        ],
        "Acorn",
      );
    if (j.channel === "apple_reviews")
      return decodeAppleReviews(
        [
          {
            id: { label: "77" },
            title: { label: "A problem" },
            content: {
              label: "The checkout fails and customer support never responds.",
            },
            updated: {label: new Date().toISOString()},
          },
        ],
        10,
      );
    if (j.channel === "discover")
      return [
        mock(
          "https://birch.example/acorn",
          "Birch vs Acorn",
          "Alternative to Acorn",
        ),
        mock("https://g2.com/acorn", "G2 Acorn", "Acorn competitors"),
      ];
    if (j.channel === "web")
      return [
        mock("https://acorn.example", "Acorn official site", "Acorn service"),
      ];
    if (j.channel === "reviews")
      return [
        mock(
          "https://reviews.example/acorn",
          "Acorn reviews",
          "Search lead only",
        ),
      ];
    if (j.channel === "public_reviews")
      return [
        mock(
          "https://reviews.example/acorn#review-1",
          "Review",
          "Checkout fails after signing in.",
          "Public structured review",
        ),
      ];
    if (j.channel === "site_links")
      return [
        mock(
          new URL("/pricing", j.target).href,
          "Pricing",
          "pricing",
          "Public navigation",
        ),
      ];
    return [
      mock(j.target, "Official page", "Plans cost $25. See feature details."),
    ];
  };
  for (let i = 0; i < 35; i++) {
    tickAutopilot(db, start + i);
    if (!(await processNext(db, mockCollect))) break;
  }
  tickAutopilot(db, start + 100);
  const f = feed(db, workspace.id);
  assert.equal(f.feedback, 2);
  assert.equal(f.automation?.website, "https://acorn.example");
  assert.equal(f.automation?.candidates.length, 1);
  assert.ok(
    f.jobs.some(
      (j) =>
        j.channel === "pricing" && j.target === "https://birch.example/pricing",
    ),
  );
  assert.equal(
    db
      .prepare("SELECT status FROM intelligence WHERE space=?")
      .get(workspace.id)?.status,
    "queued",
  );
  const { report } = await analyze(
    documents(db, workspace.id).docs,
    workspace.goal,
    workspace.metric,
  );
  assert.ok(report.topics.some((t) => t.name === "Purchase & access"));
  assert.ok(
    report.findings.some(
      (f) => f.source.channel === "apple_reviews" && f.sentiment !== "unrated",
    ),
  );
  db.prepare(
    "UPDATE intelligence SET report=?,status='done',created=?,analyzed=revision WHERE space=?",
  ).run(JSON.stringify(report), start + 110, workspace.id);
  // New evidence arrived during analysis. The final cycle refresh should queue
  // immediately even when the previous analysis was requested moments ago.
  db.prepare("UPDATE intelligence SET revision=revision+1 WHERE space=?").run(
    workspace.id,
  );
  tickAutopilot(db, start + 115);
  assert.equal(
    db
      .prepare("SELECT status FROM intelligence WHERE space=?")
      .get(workspace.id)?.status,
    "queued",
  );
  db.prepare(
    "UPDATE intelligence SET status='done',analyzed=revision WHERE space=?",
  ).run(workspace.id);
  tickAutopilot(db, start + 120);
  assert.equal(feed(db, workspace.id).automation?.status, "ready");
  const n = f.jobs.length;
  tickAutopilot(db, start + 125);
  assert.equal(feed(db, workspace.id).jobs.length, n);
  controlAutopilot(db, workspace.id, "dismiss", "https://birch.example");
  controlAutopilot(db, workspace.id, "now");
  tickAutopilot(db, start + 130);
  assert.equal(
    feed(db, workspace.id).automation?.candidates.filter(
      (c) => c.status === "candidate",
    ).length,
    0,
  );
  controlAutopilot(db,workspace.id,"restore","https://birch.example");
  assert.equal(feed(db,workspace.id).automation?.candidates.find(c=>c.url==="https://birch.example")?.status,"candidate");
  controlAutopilot(db, workspace.id, "pause");
  assert.equal(feed(db, workspace.id).automation?.enabled, false);
  assert.ok(!feed(db, workspace.id).jobs.some((j) => j.status === "queued"));
  assert.equal(feed(db, "another").automation, undefined);
  db.close();
});
test("correction learning reads only reviewed examples belonging to the workspace", async () => {
  const db = openStore(true);
  install(db);
  // Verify the inference path separately from review storage, with near-identical but distinct notes.
  const base = (id: number, body: string, theme?: string) => ({
    id,
    body,
    channel: "upload" as const,
    source: "Customer",
    url: "",
    title: "note",
    published: "",
    seen: 0,
    delta: "",
    correction: theme ? { theme } : undefined,
  });
  const a = base(
    1,
    "The little orange dots disappear unexpectedly after tapping them.",
    "Visual indicator",
  );
  const b = base(
    2,
    "The tiny orange dots disappear unexpectedly after tapping them.",
    "Visual indicator",
  );
  const c = base(
    3,
    "The small orange dots disappear unexpectedly after tapping them.",
  );
  const { report } = await analyze(
    [a, b, c],
    "Improve experience",
    "Satisfaction",
  );
  const inferred = report.findings.find((f) => f.source.id === 3);
  assert.equal(inferred?.theme, "Visual indicator");
  assert.deepEqual(new Set(inferred?.learnedFrom), new Set([1, 2]));
  const rejected=await analyze([a,b,{...c,correction:{rejectedThemes:["Visual indicator"]}}],"Improve experience","Satisfaction");
  const finding=rejected.report.findings.find(f=>f.source.id===3);
  assert.notEqual(finding?.theme,"Visual indicator");assert.equal(finding?.learnedFrom,undefined);assert.equal(finding?.suggestion,undefined);
  const job=enqueue(db,"owned","upload","notes.csv");
  persist(db,job,[a,b]);
  for(const item of documents(db,"owned").docs)db.prepare("INSERT INTO evidence_reviews VALUES(?,?)").run(item.id,JSON.stringify({theme:"Visual indicator"}));
  assert.equal(learningExamples(db,"owned").length,2);
  assert.equal(learningExamples(db, "other").length, 0);
  db.close();
});
test("edited public reviews keep history but contribute the latest version to analysis",()=>{
  const db=openStore(true);
  install(db);
  const job=enqueue(db,"owned","apple_reviews","123");
  const url="https://apps.apple.com/us/app/id123?reviewId=1";
  persist(db,job,[mock(url,"Initial","The product was good.")],1);
  persist(db,job,[mock(url,"Updated","The product now fails.")],2);
  assert.equal(feed(db,"owned").total,2);
  const {docs}=documents(db,"owned");
  assert.equal(docs.length,1);
  assert.match(docs[0].body,/now fails/);
  db.close();
});
test("review ratings survive ingestion, and direct review tasks take priority over monitored pages", async () => {
  const db = openStore(true);
  install(db);
  enqueue(db,"scope","web","Acorn official website");
  enqueue(db,"scope","site","https://acorn.example");
  const job = enqueue(db,"scope","apple_reviews","123");
  assert.equal(claim(db,Date.now(),"direct")?.id,job.id);
  const rows=decodeAppleReviews([{id:{label:"31"},content:{label:"My order never arrived."},"im:rating":{label:"2"},updated:{label:"2026-12-01"}}],123,"gb");
  persist(db,job,rows);
  assert.equal(documents(db,"scope").docs[0].rating,2);
  assert.match(rows[0].source,/GB App Store/);
  assert.equal(claim(db,Date.now(),"search")?.channel,"web");
  db.close();
});
test("navigation prefers product pages, and a blocked host is deferred without another request", async () => {
  const links=extractSiteLinks(new URL("https://acorn.example"),`<a href="/partners">Partner features</a><a href="/blog/pricing">Pricing guide</a><a href="/features">Features</a><a href="/pricing">Pricing</a>`);
  assert.deepEqual(links.map(r=>new URL(r.url).pathname),["/features","/pricing"]);
  const db=openStore(true);
  enqueue(db,"scope","site","https://acorn.example");
  enqueue(db,"scope","pricing","https://acorn.example/pricing");
  let requests=0;
  const blocked=async()=>{requests++;throw new Error("HTTP 403 · expected a public page");};
  await processNext(db,blocked,"direct");
  await processNext(db,blocked,"direct");
  assert.equal(requests,1);
  assert.equal(feed(db,"scope").jobs.filter(j=>j.status==="failed").length,2);
  db.close();
});
