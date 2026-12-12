"""Fail closed unless the checkout-inert, unrouted JBH sandbox is the sole target."""
import sys
import tomllib
from pathlib import Path

EXPECTED = {
    "name": "jussbeautifulhair-jbh-sandbox",
    "main": "worker/entry.ts",
    "compatibility_date": "2026-07-14",
    "compatibility_flags": ["nodejs_compat"],
    "workers_dev": False,
    "preview_urls": False,
    "build": {"command": "npm run build"},
    "vars": {
        "STORE_ORIGIN": "https://REPLACE-WITH-ACCESS-GATED-TEST-HOST.invalid",
        "ENABLE_LEGACY_STRIPE_CHECKOUT": "false",
        "JBH_COMMERCE_PROVIDER": "jusspay",
        "JBH_STRIPE_COMMERCE_MODE": "test",
        "JBH_JUSSPAY_LIVE_ENABLED": "false",
        "JBH_JUSSPAY_SANDBOX_ENABLED": "false",
    },
    "services": [{"binding": "JBH_JUSSPAY", "service": "jusspay-jbh-sandbox"}],
    "ratelimits": [
        {"name": "JBH_RATE_LIMITER", "namespace_id": "11004",
         "simple": {"limit": 120, "period": 60}},
    ],
    "assets": {"directory": "dist/public", "binding": "ASSETS",
               "not_found_handling": "single-page-application", "run_worker_first": True},
}


def same_contract(value, expected):
    if type(value) is not type(expected):
        return False
    if isinstance(expected, dict):
        return value.keys() == expected.keys() and all(
            same_contract(value[key], expected[key]) for key in expected
        )
    if isinstance(expected, list):
        return len(value) == len(expected) and all(
            same_contract(a, b) for a, b in zip(value, expected)
        )
    return value == expected


def check_config(text):
    return same_contract(tomllib.loads(text), EXPECTED)


if __name__ == "__main__":
    try:
        actual = Path("wrangler.sandbox.toml").read_text(encoding="utf-8")
        ok = check_config(actual)
    except (OSError, ValueError):
        ok = False
    if not ok:
        print("JBH_SANDBOX_TARGET_BLOCKED", file=sys.stderr)
        sys.exit(1)
    print("JBH_SANDBOX_TARGET_VERIFIED: private, no routes, no checkout")
