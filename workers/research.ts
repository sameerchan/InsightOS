import { openStore } from "../research/storage.ts";
import { tickAutopilot } from "../research/autopilot.ts";
import { install } from "../intelligence/store.ts";
import { processNext } from "./pipeline.ts";
import { setTimeout as delay } from "node:timers/promises";
import { searchProvider } from "../runtime/config.ts";
const db = openStore();
install(db);
const beat = () =>
  db.prepare("INSERT OR REPLACE INTO heartbeat VALUES(1,?)").run(Date.now());
beat();
const timer = setInterval(beat, 5000);
if (process.send) process.on("disconnect", () => process.exit());
const once = process.argv.includes("--once");
try {
  let cleaned=0;
  async function tick() {
    try {
      if(Date.now()-cleaned>60000){db.prepare("DELETE FROM request_budget WHERE expires<=?").run(Date.now());cleaned=Date.now();}
      tickAutopilot(db);
    } catch (e) {
      console.error(
        "Autopilot tick failed",
        e instanceof Error ? e.name : "Error",
      );
    }
  }
  if (once) {
    await tick();
    while (await processNext(db)) {
      await delay(10500);
      await tick();
    }
  } else {
    // Search retains its provider-wide spacing. Direct public retrieval can run independently.
    await Promise.all((["direct", "search"] as const).map(async (lane) => {
      while (true) {
        await tick();
        const hit = await processNext(db, undefined, lane);
        await delay(hit && lane === "search" && searchProvider()!=="off" ? 10500 : 1250);
      }
    }));
  }
} finally {
  clearInterval(timer);
  db.close();
}
