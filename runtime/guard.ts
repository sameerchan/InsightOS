import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { hosted } from "./config.ts";

export function allow(db: DatabaseSync, key: string, limit: number, window: number, now = Date.now()) {
  const digest = createHash("sha256").update(key).digest("hex");
  const row = db.prepare(`INSERT INTO request_budget(key,count,expires) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END
    WHERE expires<=? OR count<? RETURNING count`).get(digest, now+window,now,now,now,limit);
  return !!row;
}
export function validOrigin(headers: Pick<Headers,"get">) {
  const origin = headers.get("origin");
  if (hosted()) return origin === URL.parse(process.env.APP_URL ?? "")?.origin;
  const host = headers.get("host");
  return !!host && (origin === "http://"+host || origin === "https://"+host);
}
export async function boundedJSON(req: Request, maxBytes: number): Promise<unknown> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json") || Number(req.headers.get("content-length") ?? 0)>maxBytes)
    throw Error("Send bounded JSON.");
  const reader=req.body?.getReader();
  if(!reader)throw Error("Missing body.");
  const chunks:Uint8Array[]=[];
  let length=0;
  try {
    while(true){const next=await reader.read();if(next.done)break;length+=next.value.byteLength;if(length>maxBytes)throw Error("Request too large.");chunks.push(next.value);}
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally {await reader.cancel().catch(()=>{});}
}
