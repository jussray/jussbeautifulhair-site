const KEY = "jbh-checkout-attempt:v1";
const LIFETIME_MS = 30 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// A checkout attempt is operational state, not a session or user identifier.
// Store only one short-lived cart digest and the opaque request ID, never cart contents.
export async function recoverCheckoutAttempt(cart, previous, {
  storage,
  cryptoImpl = globalThis.crypto,
  now = Date.now(),
} = {}) {
  const valid = (value) => value && UUID.test(value.requestId || "") &&
    Number.isSafeInteger(value.expiresAt) && value.expiresAt > now &&
    value.expiresAt <= now + LIFETIME_MS;
  if (previous?.cart === cart && valid(previous)) return previous;

  let fingerprint;
  try {
    const bytes = new TextEncoder().encode(cart);
    const digest = await cryptoImpl.subtle.digest("SHA-256", bytes);
    fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    // Same-page retry can still use the in-memory ID if storage or digest is unavailable.
  }

  if (fingerprint && storage) {
    try {
      const record = JSON.parse(storage.getItem(KEY) || "null");
      if (valid(record) && record.fingerprint === fingerprint) {
        return { cart, requestId: record.requestId, expiresAt: record.expiresAt };
      }
    } catch {
      // Malformed or blocked storage must never prevent checkout.
    }
  }

  const entry = { cart, requestId: cryptoImpl.randomUUID(), expiresAt: now + LIFETIME_MS };
  if (fingerprint && storage) {
    try {
      storage.setItem(KEY, JSON.stringify({ fingerprint, requestId: entry.requestId, expiresAt: entry.expiresAt }));
    } catch {
      // The current page can still reuse its attempt.
    }
  }
  return entry;
}
