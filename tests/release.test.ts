import { test } from "node:test";
import assert from "node:assert/strict";
import { allow,boundedJSON,validOrigin } from "../runtime/guard.ts";
import { validateRuntime } from "../runtime/config.ts";
import { openStore } from "../research/storage.ts";
import { searchExa } from "../connectors/reach.ts";
import { parseFile } from "../connectors/uploads.ts";
import { extract } from "../connectors/pages.ts";
import { feeRates } from "../research/types.ts";

test("persistent request budgets are scoped and reset after expiry",()=>{
  const db=openStore(true);
  assert.ok(allow(db,"alice",2,1000,10));
  assert.ok(allow(db,"alice",2,1000,11));
  assert.equal(allow(db,"alice",2,1000,12),false);
  assert.ok(allow(db,"bob",2,1000,12));
  assert.ok(allow(db,"alice",2,1000,1010));
  db.close();
});
test("body limits are enforced even without content-length and invalid content is rejected",async()=>{
  const options={method:"POST",headers:{"content-type":"application/json"}};
  assert.deepEqual(await boundedJSON(new Request("https://example.test",{...options,body:'{"ok":true}'}),20),{ok:true});
  await assert.rejects(boundedJSON(new Request("https://example.test",{...options,body:'"'+"x".repeat(40)+'"'}),20));
  await assert.rejects(boundedJSON(new Request("https://example.test",{...options,body:"invalid"}),20));
});
test("hosted mode requires HTTPS, a valid signup policy and canonical request origin",()=>{
  const keys=["INSIGHT_HOSTED","APP_URL","INSIGHT_SIGNUP_MODE","INSIGHT_INVITE_CODE","INSIGHT_SEARCH_PROVIDER","EXA_API_KEY"];
  const prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try {
    Object.assign(process.env,{INSIGHT_HOSTED:"1",APP_URL:"http://example.test",INSIGHT_SIGNUP_MODE:"invite",INSIGHT_INVITE_CODE:"long-enough-invitation-code-123",INSIGHT_SEARCH_PROVIDER:"off"});
    assert.throws(validateRuntime,/HTTPS/);
    process.env.APP_URL="https://example.test";
    assert.doesNotThrow(validateRuntime);
    const headers=new Headers({origin:"https://example.test",host:"spoof.example"});
    assert.ok(validOrigin(headers));
    headers.set("origin","https://spoof.example");assert.equal(validOrigin(headers),false);
    process.env.INSIGHT_INVITE_CODE="short";assert.throws(validateRuntime,/INVITE_CODE/);
  }finally{for(const k of keys)if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];}
});
test("direct search uses the configured provider credential and keeps results as leads",async()=>{
  const before=process.env.EXA_API_KEY;process.env.EXA_API_KEY="unit-test-key";
  try{
    const request=async (input:RequestInfo|URL,init?:RequestInit)=>{
      assert.equal(input,"https://api.exa.ai/search");
      assert.equal(new Headers(init?.headers).get("x-api-key"),"unit-test-key");
      assert.equal(init?.redirect,"error");
      return Response.json({results:[{url:"https://example.org/reviews",title:"Reviews",highlights:["Search excerpt"]},{url:"javascript:alert(1)"}]});
    };
    const rows=await searchExa("Acorn reviews",request as typeof fetch);
    assert.equal(rows.length,1);assert.equal(rows[0].source,"Exa · public search result");
    await assert.rejects(searchExa("Acorn reviews",(async()=>new Response(null,{status:429})) as typeof fetch),/RATE_LIMITED/);
  }finally{if(before===undefined)delete process.env.EXA_API_KEY;else process.env.EXA_API_KEY=before;}
});
test("authorized import retains rating and the public parser handles deep markup without recursion",()=>{
  assert.equal(parseFile("reviews.csv","text,rating\nLate delivery,2")[0].rating,2);
  assert.throws(()=>parseFile("reviews.csv","text,rating\nLate delivery,8"),/Rating/);
  const html="<title>Public document</title><main>"+"<div>".repeat(5000)+"A useful review with more than thirty-five characters."+"</div>".repeat(5000)+"</main>";
  assert.match(extract(new URL("https://example.org"),html).body,/useful review/);
});
test("merchant fee rates keep plan and rate context and exclude marketing outcomes",()=>{
  const body="Basic\n0% Intro rate for the first 7 days, then\nDelivery\n15%\nPickup\n6%\nPlus\n25%\nmarketing\ncommission\nCustomer testimonials\n25%\naverage ticket lift";
  const rows=feeRates(body);assert.deepEqual(rows.map(r=>[r.plan,r.kind,r.percent]),[["Basic","introductory rate","0"],["Basic","delivery","15"],["Basic","pickup","6"],["Plus","marketing commission","25"]]);
});
