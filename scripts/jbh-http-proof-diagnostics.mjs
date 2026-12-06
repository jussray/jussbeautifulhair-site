// Only allowlisted, noncredential response metadata; never store bodies or cookies.
export function proofHttpObservation(response, label) {
  const headers = typeof response.headers === "function" ? response.headers() : response.headers;
  const get = (name) => typeof headers?.get === "function" ? headers.get(name) : headers?.[name];
  const ray = get("cf-ray") || "";
  const media = (get("content-type") || "").split(";")[0].trim().toLowerCase();
  return {
    label,
    status: typeof response.status === "function" ? response.status() : response.status,
    cfRay: /^[a-f0-9]{8,32}(?:-[a-z]{3})?$/i.test(ray) ? ray : null,
    cfChallenge: get("cf-mitigated") === "challenge",
    cloudflareServer: (get("server") || "").toLowerCase() === "cloudflare",
    contentType: /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(media) ? media : null,
    storefrontHeaders: get("x-frame-options") === "DENY" && (get("content-signal") || "").includes("search=yes"),
  };
}
