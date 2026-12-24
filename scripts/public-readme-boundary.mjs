import { createHash } from "node:crypto";

// Temporary migration bridge for the ONE unchanged historical README. Any byte
// change takes the strict public-copy path. Remove this bridge in a subsequent
// reviewed source change after the safe README is on main.
const LEGACY_README_SHA256 = "6492b8f9bdbb48b1c8dbac2d156f3b9220ad3b721a3dc36c4444fd068a8ab0f1";

function normalized(text) {
  return text.normalize("NFKC")
    .replace(/&#(?:x([0-9a-f]{1,6})|([0-9]{1,7}));?/gi, (match, hex, decimal) => {
      const value = Number.parseInt(hex ?? decimal, hex ? 16 : 10);
      return value <= 0x10ffff ? String.fromCodePoint(value) : match;
    })
    .replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&(?:sol|hyphen|lowbar|period|colon);/gi, (match) =>
      ({ "&sol;": "/", "&hyphen;": "-", "&lowbar;": "_", "&period;": ".", "&colon;": ":" })[match.toLowerCase()])
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/\\([\u0021-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u007e])/g, "$1")
    .toLowerCase();
}

export function verifyPublicReadmeBoundary(readme, contract) {
  if (typeof readme !== "string" || !readme.trim()) throw new Error("Public README is missing");
  const requiredIdentifiers = [
    contract?.privateRepository,
    contract?.privateRepository?.split("/").at(-1),
    contract?.privateOrderControl?.serviceName,
    contract?.privateOrderControl?.paidWebhookPath,
    contract?.shopify?.shopDomain,
    contract?.activeCommerce?.receiptReadinessPath,
    contract?.activeCommerce?.paidReceiptPath,
  ];
  if (requiredIdentifiers.some((value) => typeof value !== "string" || !value.trim())) {
    throw new Error("Authoritative commerce boundary metadata is missing");
  }

  if (createHash("sha256").update(readme).digest("hex") === LEGACY_README_SHA256) {
    // Preserve existing source verification without granting a standing
    // exception to any modified or newly authored operational detail.
    return "exact-legacy-transition";
  }

  const text = normalized(readme);
  const compact = text.replace(/[^a-z0-9]/g, "");
  if (requiredIdentifiers.some((value) => compact.includes(normalized(value).replace(/[^a-z0-9]/g, "")))) {
    throw new Error("Public README contains internal commerce identifiers");
  }

  const operationalDetails = [
    /(?:https?:\/\/)?github\.com\/[^\s)]+\/actions(?:\/|\b)/,
    /\/internal\//,
    /\/webhooks\//,
    /\/api\/(?:orders|confirmation|admin|vendor|suppliers?|fulfillment)\b/,
    /\.github\/workflows\//,
    /\b(?:shopify_admin|shopify_webhook_secret|stripe_secret_key|stripe_webhook_secret|cloudflare_api_token|cloudflare_browser_run_token|database_url|vite_admin_password)\b/,
    /\b(?:admin-local|vendor-docs|jbh-admin\.html|workers\.dev|wrangler\.(?:frontdoor\.)?toml)\b/,
    /\b(?:owner\/admin apis|order-mutation webhook|vendor sourcing master|gatekept factory)\b/,
    /(?:^|\n)\s*(?:\x60{3}|~~~)/,
    /<!--|<\/?(?:details|script|style|div|span|pre)\b/i,
  ];
  if (operationalDetails.some((pattern) => pattern.test(text))) {
    throw new Error("Public README contains internal operational detail");
  }

  const boundary = "the public storefront is intended for shopping information only; private business operations and customer order records must remain protected and separate.";
  if (!text.split(/\r?\n/).some((line) => line === boundary)) {
    throw new Error("Public README must explicitly preserve the customer-facing and private operations boundary");
  }

  return "public-copy";
}
