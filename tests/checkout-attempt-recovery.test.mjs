import assert from "node:assert/strict";
import test from "node:test";
import { recoverCheckoutAttempt } from "../client/src/lib/checkoutAttempt.mjs";

const live = JSON.stringify(["live", [["jbh:synthetic-variant:1200", 1]]]);
const makeStorage = () => {
  const entries = new Map();
  return {
    entries,
    getItem: (key) => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
  };
};

test("lost response and reload reuse the same attempt without retaining cart contents", async () => {
  const storage = makeStorage();
  const one = await recoverCheckoutAttempt(live, null, {storage, now: 100});
  assert.equal(await recoverCheckoutAttempt(live, one, {storage, now: 101}), one);
  const retried = await recoverCheckoutAttempt(live, null, {storage, now: 102});
  assert.deepEqual(retried, one);
  const records = [...storage.entries.values()];
  assert.equal(records.length, 1);
  assert.doesNotMatch(records[0], /synthetic-variant/);
  assert.deepEqual(Object.keys(JSON.parse(records[0])).sort(), ["expiresAt", "fingerprint", "requestId"]);
});

test("different quantities, test mode, and expired attempts use fresh identifiers", async () => {
  const storage = makeStorage();
  const one = await recoverCheckoutAttempt(live, null, {storage, now: 100});
  const qty = await recoverCheckoutAttempt(live.replace(",1]", ",2]"), one, {storage, now: 101});
  const sandbox = await recoverCheckoutAttempt(live.replace('"live"', '"sandbox"'), qty, {storage, now: 102});
  const expired = await recoverCheckoutAttempt(sandbox.cart, sandbox, {storage, now: sandbox.expiresAt});
  assert.equal(new Set([one, qty, sandbox, expired].map(x => x.requestId)).size, 4);
});

test("blocked storage does not break in-page retry", async () => {
  const storage = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  const one = await recoverCheckoutAttempt(live, null, {storage, now: 100});
  assert.equal(await recoverCheckoutAttempt(live, one, {storage, now: 101}), one);
});
