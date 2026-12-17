import { openStore } from "../research/storage.ts";
import { processNext } from "./pipeline.ts";
import { setTimeout as delay } from "node:timers/promises";
const db = openStore();
const beat = () =>
  db.prepare("INSERT OR REPLACE INTO heartbeat VALUES(1,?)").run(Date.now());
beat();
const timer = setInterval(beat, 5000);
if (process.send) process.on("disconnect", () => process.exit());
const once = process.argv.includes("--once");
try {
  do {
    const hit = await processNext(db);
    if (!hit && once) break;
    await delay(hit ? 10500 : 1250);
  } while (true);
} finally {
  clearInterval(timer);
  db.close();
}
