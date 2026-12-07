import assert from "node:assert/strict";
import test from "node:test";
import { commerceObservationForReceipt, proveJussPay } from "../scripts/jusspay-production-proof.mjs";
const origin="https://jussbeautifulhair.com", sha="a".repeat(40);
const identity={contract:"jbh-public-build-proof-v1",publicSafe:true,sourceCommitSha:sha,provider:"cloudflare-workers-builds"};
function fixture({catalog={mode:"live",products:[{shopifyProductId:"jbh:catalog",availableForSale:true}]},build=identity,legacyStatus=503,challenge=false,redirect=false,checkoutStatus=catalog.mode==="live"?200:404,checkout={enabled:true,mode:"live"},checkoutChallenge=false}={}){
 const paths=[],observations=[];
 const checkoutPath="/api/jusspay/live/checkout";
 const page={async goto(url){
  paths.push(url);
  const path=new URL(url).pathname;
  const blocked=(challenge&&path==="/api/commerce/catalog")||(checkoutChallenge&&path===checkoutPath);
  const status=blocked?403:path==="/api/shopify/catalog"?legacyStatus:path===checkoutPath?checkoutStatus:200;
  const body=path==="/.well-known/jbh-build-proof.json"?build:path==="/api/commerce/catalog"?catalog:path===checkoutPath?checkout:{error:"disabled"};
  return {status:()=>status,url:()=>redirect&&path==="/api/commerce/catalog"?"https://example.invalid/":url,headers:()=>({"content-type":blocked?"text/html":"application/json",...(blocked?{"cf-mitigated":"challenge"}:{})}),async json(){assert.equal(blocked,false,"challenge body must not be parsed");return body;}};
 }};
 return {paths,observations,run:()=>proveJussPay(page,{origin,expectedHead:sha,observe:async o=>observations.push(o)})};
}
test("read-only browser proof binds live catalog, live checkout health and disabled legacy route to exact SHA",async()=>{
 const f=fixture(), receipt=await f.run();
 assert.equal(receipt.checkoutReady,true);assert.equal(receipt.sourceCommitSha,sha);
 assert.equal(receipt.legacyShopifyDisabled,true);assert.equal(receipt.scope,"no-payment-readback");
 assert.deepEqual(f.paths,["/.well-known/jbh-build-proof.json","/api/commerce/catalog","/api/jusspay/live/checkout","/api/shopify/catalog"].map(x=>origin+x));
});
test("unavailable provider remains a blocked commercial launch without sellable items",async()=>{
 const f=fixture({catalog:{mode:"jusspay_unavailable",products:[]}});
 assert.equal((await f.run()).checkoutReady,false);
});
test("challenge is retained as failed observation and never parsed as catalog",async()=>{
 const f=fixture({challenge:true});await assert.rejects(f.run(),/challenge/i);
 assert.equal(f.observations.at(-1).cfChallenge,true);assert.equal(f.paths.length,2);
});
test("wrong SHA, redirect, legacy availability and unapproved item fail closed",async()=>{
 for(const options of [{build:{...identity,sourceCommitSha:"b".repeat(40)}},{redirect:true},{legacyStatus:200},{catalog:{mode:"live",products:[{shopifyProductId:"other",availableForSale:true}]}},{catalog:{mode:"jusspay_unavailable",products:[{}]}}]){
  await assert.rejects(fixture(options).run());
 }
});

test("a live catalog alone cannot prove checkout readiness",async()=>{
 for(const options of [{checkoutStatus:404},{checkoutStatus:503},{checkout:{enabled:false,mode:"live"}},{checkout:{enabled:true,mode:"sandbox"}},{checkoutChallenge:true}]){
  const f=fixture(options);
  await assert.rejects(f.run(),/live checkout/i);
  assert.equal(f.observations.at(-1).label,"live checkout");
 }
});
test("inconsistent catalog and live checkout readiness does not pass",async()=>{
 const f=fixture({catalog:{mode:"jusspay_unavailable",products:[]},checkoutStatus:200});
 await assert.rejects(f.run(),/live checkout/i);
});

test("canonical receipt never upgrades no-payment observations to commercial launch evidence",async()=>{
 const target={expectedHead:sha,runId:"123",runAttempt:"2"};
 const stamp=proof=>({...proof,workflowRunId:"123",workflowRunAttempt:"2",extraPrivateField:"ignored"});
 const blocked=stamp(await fixture({catalog:{mode:"jusspay_unavailable",products:[]}}).run());
 const ready=stamp(await fixture().run());
 assert.deepEqual(commerceObservationForReceipt(blocked,target),{
  provider:"jusspay",checkout_readiness:"blocked",payment_proof:"unverified",fulfillment_proof:"unverified",commercial_launch:"not_verified",
 });
 assert.deepEqual(commerceObservationForReceipt(ready,target),{
  provider:"jusspay",checkout_readiness:"observed",payment_proof:"unverified",fulfillment_proof:"unverified",commercial_launch:"not_verified",
 });
 for(const invalid of [null,{...ready,sourceCommitSha:"b".repeat(40)},{...ready,workflowRunAttempt:"1"},{...blocked,checkoutReady:true},{...ready,checkoutReady:"true"},{...ready,liveCheckoutStatus:503},{...ready,scope:"payment"}]){
  assert.throws(()=>commerceObservationForReceipt(invalid,target),/receipt/i);
 }
});
