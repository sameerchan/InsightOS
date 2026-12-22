import { DatabaseSync } from "node:sqlite";
import { statSync } from "node:fs";
import { models, artifacts, modelDir } from "../intelligence/models.ts";
import assert from "node:assert/strict";
import { databasePath } from "../research/storage.ts";
assert(
  Number(process.versions.node.split(".")[0]) >= 24,
  "Use Node 24 or later",
);
for (const [model] of Object.values(models)) {
  for (const file of artifacts)
    assert(
      statSync(modelDir + model + "/" + file).size > 0,
      "Missing model data. Run npm run models.",
    );
}
console.log("Local model files present");
const db = new DatabaseSync(databasePath(), { readOnly: true });
try {
  assert.equal(
    db.prepare("PRAGMA quick_check").get().quick_check,
    "ok",
    "Check database integrity before continuing",
  );
  assert.equal(
    db.prepare("PRAGMA foreign_key_check").get(),
    undefined,
    "Database references need repair",
  );
  console.log("SQLite quick check and references passed");
  for (const [name, table, age] of [
    ["Research", "heartbeat", 20000],
    ["Analyst", "ai_health", 30000],
    ["Weekly reports", "weekly_health", 180000],
  ]) {
    const row = db.prepare("SELECT * FROM " + table + " WHERE id=1").get();
    const ready = row && !row.failed && row.stamp > Date.now() - age;
    console.log(name, ready ? "online" : "not ready");
    if (!ready) process.exitCode = 1;
  }
} finally {
  db.close();
}
