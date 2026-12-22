import { fork } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { validateRuntime, hosted } from "../runtime/config.ts";
import { models, artifacts, modelDir } from "../intelligence/models.ts";
const require = createRequire(import.meta.url);
const [mode, ...args] = process.argv.slice(2);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
validateRuntime();
if(hosted()&&Object.values(models).some(([model])=>artifacts.some(file=>{try{return statSync(modelDir+model+"/"+file).size===0;}catch{return true;}})))throw Error("Install the local models with npm run models before starting the hosted service.");
const server = fork(require.resolve("next/dist/bin/next"), [
  mode,
  "-H",
  hosted() && process.env.INSIGHT_BIND_HOST!=="127.0.0.1" ? "0.0.0.0" : "127.0.0.1",
  ...args,
]);
const worker = fork("workers/research.ts");
const analyst = fork("workers/analysis.ts");
let closing = false;
function close(code) {
  if (closing) return;
  closing = true;
  server.kill();
  worker.kill();
  analyst.kill();
  process.exitCode = code ?? 1;
}
server.once("exit", close);
worker.once("exit", close);
analyst.once("exit", close);
process.on("SIGINT", () => close(0));
process.on("SIGTERM", () => close(0));
