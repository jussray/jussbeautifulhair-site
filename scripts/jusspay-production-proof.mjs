import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { connectJbhProofBrowser } from "./jbh-live-browser.mjs";
import { proofHttpObservation } from "./jbh-http-proof-diagnostics.mjs";

const canonicalOrigin="https://jussbeautifulhair.com";
const outputDir="artifacts/jusspay-production";

// Fixed GET navigations only. No checkout session, payment, cart, or credential submission.
export async function proveJussPay(page,{origin,expectedHead,observe}){
 assert.equal(origin,canonicalOrigin,"Unexpected storefront origin");
 assert.match(expectedHead,/^[a-f0-9]{40}$/i,"Exact release SHA required");
 async function probe(path,label,status){
  const url=origin+path;
  const response=await page.goto(url,{waitUntil:"domcontentloaded",timeout:60000});
  assert.ok(response,label+": no response");
  const observation=proofHttpObservation(response,label);
  await observe(observation);
  assert.equal(observation.cfChallenge,false,label+": Cloudflare challenge; production proof blocked");
  assert.equal(response.url(),url,label+": unexpected redirect");
  assert.ok([status].flat().includes(observation.status),label+": unexpected HTTP status "+observation.status);
  assert.equal(observation.contentType,"application/json",label+": expected JSON");
  return response;
 }
 const identity=await (await probe("/.well-known/jbh-build-proof.json","build-proof",200)).json();
 assert.equal(identity.contract,"jbh-public-build-proof-v1");
 assert.equal(identity.publicSafe,true);
 assert.equal(identity.sourceCommitSha,expectedHead,"JussPay readback must match exact deployed SHA");
 assert.ok(["cloudflare-workers-builds","cloudflare-manual-activation"].includes(identity.provider),"Untrusted build proof provider");
 const catalog=await (await probe("/api/commerce/catalog","jusspay-catalog",200)).json();
 assert.ok(["live","jusspay_unavailable"].includes(catalog.mode),"Public commerce authority is not JussPay");
 assert.ok(Array.isArray(catalog.products),"Catalog must be an array");
 const checkoutReady=catalog.mode==="live";
 if(!checkoutReady)assert.equal(catalog.products.length,0,"Unready JussPay must not advertise items");
 else {
  assert.ok(catalog.products.length>0,"Live JussPay requires approved entries");
  assert.ok(catalog.products.every(x=>x.shopifyProductId==="jbh:catalog"&&x.availableForSale===true),"Live catalog has unapproved item");
 }
 const liveCheckout=await probe("/api/jusspay/live/checkout","live checkout",checkoutReady?200:[404,503]);
 if(checkoutReady){
  const readiness=await liveCheckout.json();
  assert.ok(readiness?.enabled===true&&readiness.mode==="live","live checkout: endpoint did not attest live readiness");
 }
 await probe("/api/shopify/catalog","legacy-shopify",503);
 return {provider:"jusspay",mode:catalog.mode,checkoutReady,liveCheckoutStatus:liveCheckout.status(),legacyShopifyDisabled:true,scope:"no-payment-readback",sourceCommitSha:identity.sourceCommitSha,url:origin,observed_at:new Date().toISOString()};
}
// An exact-run storefront observation is not a payment or fulfillment receipt.
export function commerceObservationForReceipt(proof,{expectedHead,runId,runAttempt}){
 const validIdentity=/^[a-f0-9]{40}$/.test(expectedHead)&&/^\d+$/.test(runId)&&/^\d+$/.test(runAttempt)&&
  proof?.provider==="jusspay"&&proof.scope==="no-payment-readback"&&proof.url===canonicalOrigin&&
  proof.sourceCommitSha===expectedHead&&proof.workflowRunId===runId&&proof.workflowRunAttempt===runAttempt&&
  proof.legacyShopifyDisabled===true;
 const live=proof?.mode==="live"&&proof.checkoutReady===true&&proof.liveCheckoutStatus===200;
 const blocked=proof?.mode==="jusspay_unavailable"&&proof.checkoutReady===false&&[404,503].includes(proof.liveCheckoutStatus);
 assert.ok(validIdentity&&(live||blocked),"Invalid exact-run JussPay observation for production receipt");
 return {
  provider:"jusspay",
  checkout_readiness:live?"observed":"blocked",
  payment_proof:"unverified",
  fulfillment_proof:"unverified",
  commercial_launch:"not_verified",
 };
}

async function main(){
 const observations=[];
 await mkdir(outputDir,{recursive:true});
 let browser,page,transport;
 try{
  const {chromium}=await import("playwright");
  ({browser,transport}=await connectJbhProofBrowser(chromium));
  page=await browser.newPage({viewport:{width:390,height:844}});
  const receipt=await proveJussPay(page,{origin:process.env.LIVE_STOREFRONT_URL,expectedHead:process.env.EXPECTED_HEAD_SHA,observe:async observation=>{
   observations.push(observation);
   await writeFile(outputDir+"/http-observations.json",JSON.stringify(observations,null,2));
  }});
  await writeFile(outputDir+"/provider.json",JSON.stringify({...receipt,browserTransport:transport,workflowRunId:process.env.GITHUB_RUN_ID,workflowRunAttempt:process.env.GITHUB_RUN_ATTEMPT},null,2));
  console.log(receipt.checkoutReady?"JussPay live catalog and checkout readiness observed; no session or payment tested.":"JussPay checkout unavailable; commercial launch remains blocked.");
 }catch{
  await writeFile(outputDir+"/failure-manifest.json",JSON.stringify({state:"BLOCKED",expectedHead:process.env.EXPECTED_HEAD_SHA,transport:transport??null,observations},null,2));
  console.error("JussPay production proof blocked; inspect sanitized HTTP observations. No payment submitted.");
  process.exitCode=1;
 }finally{
  if(page)await page.close();
  if(browser)await browser.close();
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
