import { statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { validateRuntime } from "../runtime/config.ts";
import { models, artifacts, modelDir } from "../intelligence/models.ts";

validateRuntime();
const missing = Object.values(models).some(([model])=>artifacts.some(file=>{
  try{return statSync(modelDir+model+"/"+file).size===0;}catch{return true;}
}));
if(missing){
  const result=spawnSync(process.execPath,["scripts/models.mjs"],{stdio:"inherit",timeout:900000});
  if(result.status!==0)throw Error("Model setup failed. Inspect the setup log and retry.");
}
process.argv.splice(2,process.argv.length-2,"start","-p","3000");
await import("./serve.mjs");
