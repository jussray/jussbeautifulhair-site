import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const checkout = readFileSync(new URL("../client/src/pages/Checkout.tsx", import.meta.url), "utf8");

test("a disconnect invalidates cart approval and reconnect requires a fresh online readiness check",()=>{
  assert.match(checkout,/addEventListener\("offline", onConnectivityChange\)/);
  assert.match(checkout,/addEventListener\("online", onConnectivityChange\)/);
  assert.match(checkout,/connection\.epoch, checkoutRetry/);
  assert.match(checkout,/checkoutModeResolved = approvedCartKey === cartKey && connection\.online/);
  assert.match(checkout,/currentConnection\(\).*throw new Error/s);
  assert.match(checkout,/\[stripeCart, cartKey, connection\]/);
  assert.match(checkout,/You are offline\. Your cart stays in this tab/);
});

import { createCheckoutConnectivity } from "../client/src/lib/checkoutConnectivity.mjs";
test("offline start, disconnect, reconnect and stale async checkout completions fail closed",()=>{
 const gate=createCheckoutConnectivity(false);
 const offline=gate.snapshot();
 assert.equal(gate.isCurrent(offline,true),false);
 const online=gate.transition(true);
 assert.equal(gate.isCurrent(online,true),true);
 assert.equal(gate.isCurrent(online,false),false);
 const lost=gate.transition(false);
 assert.equal(gate.isCurrent(online,true),false);
 assert.equal(gate.isCurrent(lost,true),false);
 const reconnected=gate.transition(true);
 assert.equal(gate.isCurrent(reconnected,true),true);
 assert.equal(gate.isCurrent(online,true),false);
 assert.equal(gate.isCurrent({...reconnected},true),false);
 assert.equal(reconnected.epoch,3);
});
test("no automatic checkout mutation on reconnect; online gate rechecked at async POST and handoff boundaries",()=>{
 const discovery=checkout.slice(checkout.indexOf("const discoverCheckoutMode"),checkout.indexOf("void discoverCheckoutMode"));
 assert.doesNotMatch(discovery,/method:\s*"POST"|location\.assign/);
 assert.match(discovery,/if \(!canApprove\(\)\) return;/);
 const submit=checkout.slice(checkout.indexOf("const placeOrder"),checkout.indexOf("return (\n    <Layout>"));
 assert.match(submit,/await recoverCheckoutAttempt[\s\S]*if \(!currentConnection\(\)\) throw new Error\(ONLINE_CHANGED\);\s*checkoutStarted = true;\s*const response = await fetch\(checkoutPath/);
 assert.match(submit,/await response\.json[\s\S]*if \(!currentConnection\(\)\) throw new Error[\s\S]*window\.location\.assign\(approvedCheckoutUrl\)/);
 assert.doesNotMatch(submit,/localStorage|serviceWorker|queue\./);
});
