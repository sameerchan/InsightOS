import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { databasePath } from "../research/storage.ts";
import { basename } from "node:path";
const source=databasePath();
const name=basename(source,".sqlite");
const path =
  ".data/backups/" + name + "-" + Date.now() + "-" + randomUUID() + ".sqlite";
const db = new DatabaseSync(source, { readOnly: true });
try {
  mkdirSync(".data/backups", { recursive: true, mode: 0o700 });
  await backup(db, path);
} finally {
  db.close();
}
const copy = new DatabaseSync(path);
try {
  chmodSync(path,0o600);
  copy.exec("PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON;");
  for(const table of ["sessions","request_budget"]){
    if(copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))copy.exec(`DELETE FROM ${table}`);
  }
  copy.exec("VACUUM;");
  assert.equal(copy.prepare("PRAGMA quick_check").get().quick_check, "ok");
  if(copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sessions'").get())assert.equal(copy.prepare("SELECT count(*) AS n FROM sessions").get().n, 0);
  assert.equal(copy.prepare("PRAGMA foreign_key_check").get(), undefined);
  console.log("Verified private backup", path);
} finally {
  copy.close();
}
