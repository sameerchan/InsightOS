import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublic, extract, page } from "../connectors/pages.ts";
import { decode, query } from "../connectors/reach.ts";
import { parseFile } from "../connectors/uploads.ts";
import {
  openStore,
  claim,
  enqueue,
  feed,
  persist,
} from "../research/storage.ts";
import { processNext } from "../workers/pipeline.ts";
import { priceLines } from "../research/types.ts";
test("plan quotas alone are not prices", () => {
  assert.deepEqual(priceLines("Pro\n8,000 credits, 10 exports"), []);
  assert.deepEqual(priceLines("₹999 / month\nPro 30 EUR\nFree\n$19"), [
    "₹999 / month",
    "Pro 30 EUR",
    "$19",
  ]);
});

test("private networks, credentials and non-web protocols are blocked", async () => {
  for (const ip of [
    "127.0.0.1",
    "::1",
    "::ffff:10.1.2.3",
    "169.254.169.254",
    "192.168.0.1",
    "100.64.0.1",
    "fc00::1",
    "2002:7f00:1::",
  ])
    assert.equal(isPublic(ip), false, ip);
  assert.ok(isPublic("8.8.8.8"));
  for (const u of [
    "http://127.1",
    "http://[::1]/",
    "file:///etc/hosts",
    "http://user@remote.example",
  ])
    await assert.rejects(page(u));
});
test("version history preserves a return to a previous plan and never replaces evidence after failure", async () => {
  const db = openStore(true);
  const job = enqueue(
    db,
    "space",
    "pricing",
    "https://example.org/pricing",
    86400000,
  );
  const read = (price: number) => async () => [
    extract(
      new URL(job.target),
      "<title>Plans</title><nav>ignore</nav><main><h1>Customer plans</h1><p>Pro subscription for teams $" +
        price +
        "</p><script>ignore</script></main>",
    ),
  ];
  for (const price of [10, 10, 20, 10]) {
    enqueue(db, "space", "pricing", job.target, 86400000);
    await processNext(db, read(price));
  }
  const before = feed(db, "space");
  assert.equal(before.total, 3);
  assert.match(before.items[0].delta, /\$20/);
  assert.doesNotMatch(before.items[0].body, /ignore/);
  assert.equal(claim(db, before.jobs[0].due - 1), undefined);
  enqueue(db, "space", "pricing", job.target, 86400000);
  await processNext(db, async () => {
    throw Error("HTTP 403");
  });
  const after = feed(db, "space");
  assert.equal(after.jobs[0].status, "failed");
  assert.deepEqual(after.items, before.items);
  assert.equal(claim(db, after.jobs[0].due)?.id, job.id);
  assert.equal(claim(db, after.jobs[0].due), undefined);
  db.close();
});
test("CSV quoting, canonical duplicates, attribution and workspace isolation", () => {
  const db = openStore(true),
    job = enqueue(db, "mine", "upload", "notes.csv");
  const notes = parseFile(
    "notes.csv",
    'text,source,date,url\n"too,  slow",Survey,2026-10-01,https://example.org\n"too, slow",Survey,2026-10-01,https://example.org',
  );
  assert.equal(persist(db, job, notes), 1);
  assert.equal(persist(db, job, notes), 0);
  assert.equal(feed(db, "other").total, 0);
  assert.equal(feed(db, "mine").items[0].published, "2026-10-01");
  assert.throws(() => parseFile("bad.csv", "text,url\nHello,javascript:test"));
  assert.throws(() => parseFile("bad.csv", "body\nHello"));
  assert.equal(parseFile("notes.md", "One\n\nTwo").length, 2);
  db.prepare("DELETE FROM research_jobs WHERE id=?").run(job.id);
  assert.equal(db.prepare("SELECT count(*) n FROM evidence").get()?.n, 0);
  db.close();
});
test("Agent Reach filters unsafe links, removes tracking and pauses scheduled failures", async () => {
  const db = openStore(true),
    job = enqueue(db, "mine", "reddit", "bookings", 86400000);
  assert.match(query(job), /site:reddit/);
  const data = decode(
    JSON.stringify({
      ok: true,
      items: [
        { url: "https://example.org/?utm_source=feed", text: "Test" },
        { url: "javascript:alert(1)" },
      ],
    }),
  );
  assert.equal(data.length, 1);
  assert.equal(data[0].url, "https://example.org/");
  await processNext(db, async () =>
    decode('{"ok":false,"error":{"code":"NEED_LOGIN"}}'),
  );
  const failed = feed(db, "mine").jobs[0];
  assert.equal(failed.interval, 0);
  assert.match(failed.message, /NEED_LOGIN/);
  db.close();
});
test("provider cooldown pauses search across workspaces while page jobs can continue", async () => {
  const db = openStore(true);
  enqueue(db, "A", "reviews", "reviews", 86400000);
  await processNext(db, async () =>
    decode('{"ok":false,"error":{"code":"RATE_LIMITED"}}'),
  );
  enqueue(db, "B", "discover", "competitors");
  const p = enqueue(db, "B", "site", "https://example.org");
  assert.equal(claim(db)?.id, p.id);
  assert.equal(claim(db), undefined);
  assert.equal(claim(db, Date.now() + 3600001)?.channel, "discover");
  db.close();
});
