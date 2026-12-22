import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore, persist, enqueue } from "../research/storage.ts";
import { install } from "../intelligence/store.ts";
import { archiveNext } from "../workers/weekly.ts";
import { dashboard, monday } from "../intelligence/weekly.ts";
import { trial, type Space } from "../app/model.ts";

const now = new Date(2026, 0, 5, 10, 30).getTime();
const start = monday(now);
const person = { ...trial, id: "A", trial: false };
const note = (body: string) => ({
  title: "Feedback",
  body,
  url: "",
  source: "Survey",
});
function setup(space: Space = person) {
  const db = openStore(true);
  install(db);
  db.exec("CREATE TABLE spaces(id TEXT PRIMARY KEY,body TEXT)");
  db.prepare("INSERT INTO spaces VALUES(?,?)").run(
    space.id,
    JSON.stringify(space),
  );
  return db;
}
test("deleting a source during inference prevents the weekly write", async () => {
  const db = setup();
  const job = enqueue(db, "A", "upload", "removed");
  persist(db, job, [note("The app crashed yesterday")], start - 1);
  const pending = archiveNext(db, now);
  db.prepare("DELETE FROM research_jobs WHERE id=?").run(job.id);
  await pending;
  assert.deepEqual(dashboard(db, person, true, now).past, []);
  db.close();
});
test("calendar year boundary, first capture, changed snapshots and workspace scope", () => {
  const db = setup();
  assert.equal(new Date(monday(now, -1)).getDate(), 29);
  assert.equal(monday(start - 1), monday(now, -1));
  assert.equal(monday(start), start);
  const page = enqueue(
    db,
    "A",
    "pricing",
    "https://example.org/prices?secret=private",
  );
  persist(db, page, [note("USD 10")], start);
  persist(db, page, [note("USD 10")], start + 1);
  persist(db, page, [note("USD 12")], start + 2);
  persist(
    db,
    enqueue(db, "A", "web", "search"),
    [note("Unverified claim")],
    start + 3,
  );
  persist(db, enqueue(db, "B", "upload", "private"), [note("Private")], start);
  const summary = dashboard(db, person, true, now);
  assert.deepEqual(summary.live.totals, { notes: 0, pages: 2, leads: 1 });
  assert.deepEqual(summary.live.days[0], summary.live.totals);
  assert.deepEqual(summary.live.changes, [["example.org", 1]]);
  assert.ok(!JSON.stringify(summary).includes("private"));
  db.close();
});
test("completed weeks use local inference, catch up once and purge on correction and deletion", async () => {
  const db = setup();
  const source = enqueue(db, "A", "upload", "old");
  persist(
    db,
    source,
    [
      note("Our delivery was very late!"),
      note("Our delivery was very late!!!"),
    ],
    start - 1,
  );
  persist(db, source, [note("New week")], start);
  persist(db, source, [note("Last month")], monday(now, -3));
  persist(db, source, [note("Expired")], monday(now, -13));
  assert.equal(await archiveNext(db, now), true);
  assert.equal(await archiveNext(db, now), true);
  assert.equal(await archiveNext(db, now), false);
  const { live, past } = dashboard(db, person, true, now);
  assert.equal(live.totals.notes, 1);
  assert.equal(past.length, 2);
  assert.equal(past[0].days[6].notes, 2);
  assert.equal(past[0].covered, 1);
  assert.equal(past[0].topics[0].name, "Delivery & waiting");
  assert.equal(past[0].through, "2026-01-04");
  assert.ok(!JSON.stringify(past).includes("Our delivery"));
  assert.equal(dashboard(db, person, false, now).past.length, 0);
  assert.equal(dashboard(db, { ...person, id: "B" }, true, now).past.length, 0);
  db.prepare("INSERT INTO evidence_reviews VALUES(?,?)").run(
    1,
    '{"excluded":true}',
  );
  assert.equal(dashboard(db, person, true, now).past.length, 1);
  assert.equal(await archiveNext(db, now), true);
  db.prepare("DELETE FROM research_jobs WHERE id=?").run(source.id);
  assert.equal(dashboard(db, person, true, now).past.length, 0);
  assert.equal(await archiveNext(db, now), false);
  db.close();
});
test("a decision alone is reportable, zero is measured, a stop without data is separate", async () => {
  const exp = {
    id: "a",
    version: 1,
    theme: "Service",
    brief: 1,
    notes: 3,
    negative: 2,
    metric: "Delay",
    hypothesis: "Trial",
    owner: "Tester",
    review: "2026-01-05",
    baseline: 5,
    target: 2,
  };
  const space = {
    ...person,
    experiments: [
      {
        ...exp,
        outcome: {
          decision: "Adopt" as const,
          date: start - 1,
          reason: "Test",
          result: 0,
        },
      },
      {
        ...exp,
        id: "b",
        outcome: { decision: "Stop" as const, date: now, reason: "Stopped" },
      },
      { ...exp, id: "c" },
    ],
  };
  const db = setup(space);
  assert.equal(await archiveNext(db, now), true);
  const summary = dashboard(db, space, true, now);
  assert.equal(summary.past[0].decisions[0].met, true);
  assert.equal(summary.live.decisions[0].met, undefined);
  assert.equal(summary.due.length, 1);
  assert.equal(await archiveNext(db, monday(now, 13)), false);
  assert.equal(
    dashboard(db, space, true, monday(now, 13)).past.some(
      (w) => w.start === "2025-12-29",
    ),
    false,
  );
  db.close();
});
