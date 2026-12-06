import { test } from "node:test";
import assert from "node:assert/strict";
import { proofHttpObservation } from "../scripts/jbh-http-proof-diagnostics.mjs";

test("edge challenge metadata is recorded without exposing credentials or bodies", () => {
  const response = new Response("private response", {status:403,headers:{"cf-ray":"abcdef0123456789-IAD","cf-mitigated":"challenge","server":"cloudflare","content-type":"text/html; charset=utf-8","set-cookie":"secret","authorization":"secret"}});
  assert.deepEqual(proofHttpObservation(response,"catalog"),{label:"catalog",status:403,cfRay:"abcdef0123456789-IAD",cfChallenge:true,cloudflareServer:true,contentType:"text/html",storefrontHeaders:false});
});
test("Playwright response metadata identifies storefront headers without inferring the cause of a block", () => {
  const response={status:()=>200,headers:()=>({"x-frame-options":"DENY","content-signal":"search=yes","cf-ray":"unexpected private text","content-type":"application/json"})};
  assert.deepEqual(proofHttpObservation(response,"desktop"),{label:"desktop",status:200,cfRay:null,cfChallenge:false,cloudflareServer:false,contentType:"application/json",storefrontHeaders:true});
});
