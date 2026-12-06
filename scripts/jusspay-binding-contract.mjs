import { parse } from "smol-toml";

// Source configuration only. It never implies a provider connection or payment readiness.
export function verifyJussPayBinding(source, expectedService) {
  const config = parse(source);
  if (config.vars?.JBH_COMMERCE_PROVIDER !== "jusspay") throw new Error("JussPay must be the configured commerce provider");
  if (config.vars?.ENABLE_LEGACY_STRIPE_CHECKOUT !== "false") throw new Error("The legacy direct checkout must remain disabled");
  const matches = (config.services ?? []).filter(({ binding }) => binding === "JBH_JUSSPAY");
  if (matches.length !== 1 || matches[0].service !== expectedService ||
      (matches[0].environment !== undefined && matches[0].environment !== "production") ||
      matches[0].entrypoint !== undefined) {
    throw new Error("JussPay service binding is missing, ambiguous, or targets the wrong Worker");
  }
}
