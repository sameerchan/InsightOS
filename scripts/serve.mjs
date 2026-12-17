import { fork } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const [mode, ...args] = process.argv.slice(2);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const server = fork(require.resolve("next/dist/bin/next"), [
  mode,
  "-H",
  "127.0.0.1",
  ...args,
]);
const worker = fork("workers/research.ts");
let closing = false;
function close(code) {
  if (closing) return;
  closing = true;
  server.kill();
  worker.kill();
  process.exitCode = code ?? 1;
}
server.once("exit", close);
worker.once("exit", close);
process.on("SIGINT", () => close(0));
process.on("SIGTERM", () => close(0));
