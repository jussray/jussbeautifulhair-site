"""Offline regression checks for JBH's bootstrap deployment target."""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("sandbox_target", ROOT / "scripts/verify-jbh-sandbox-target.py")
sandbox_target = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sandbox_target)
CONFIG = (ROOT / "wrangler.sandbox.toml").read_text(encoding="utf-8")


class SandboxTargetTests(unittest.TestCase):
    def test_exact_committed_config(self):
        self.assertTrue(sandbox_target.check_config(CONFIG))

    def test_rejects_unsafe_drift(self):
        mutations = [
            ('name = "jussbeautifulhair-jbh-sandbox"', 'name = "jussbeautifulhair-site"'),
            ("workers_dev = false", "workers_dev = true"),
            ("workers_dev = false", "workers_dev = 0"),
            ("preview_urls = false", "preview_urls = true"),
            ('JBH_JUSSPAY_LIVE_ENABLED = "false"', 'JBH_JUSSPAY_LIVE_ENABLED = "true"'),
            ('JBH_JUSSPAY_SANDBOX_ENABLED = "false"', 'JBH_JUSSPAY_SANDBOX_ENABLED = "true"'),
            ('ENABLE_LEGACY_STRIPE_CHECKOUT = "false"', 'ENABLE_LEGACY_STRIPE_CHECKOUT = "true"'),
            ('JBH_STRIPE_COMMERCE_MODE = "test"', 'JBH_STRIPE_COMMERCE_MODE = "live"'),
            ('service = "jusspay-jbh-sandbox"', 'service = "jusspay"'),
            ('namespace_id = "11004"', 'namespace_id = "1003"'),
            ("https://REPLACE-WITH-ACCESS-GATED-TEST-HOST.invalid", "https://jussbeautifulhair.com"),
            ('directory = "dist/public"', 'directory = "."'),
        ]
        for before, after in mutations:
            with self.subTest(before=before):
                self.assertIn(before, CONFIG)
                self.assertFalse(sandbox_target.check_config(CONFIG.replace(before, after)))

    def test_rejects_routes_environments_and_parse_errors(self):
        self.assertFalse(sandbox_target.check_config('routes = ["jussbeautifulhair.com/*"]\n' + CONFIG))
        self.assertFalse(sandbox_target.check_config(CONFIG + '\n[env.production]\nworkers_dev = true\n'))
        with self.assertRaises(ValueError):
            sandbox_target.check_config(CONFIG + '\n[vars]\n')

    def test_workflow_has_no_privileged_pull_request_path(self):
        workflow = (ROOT / ".github/workflows/jbh-sandbox-storefront.yml").read_text(encoding="utf-8")
        self.assertNotIn("pull_request_target:", workflow)
        self.assertIn("github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'", workflow)
        self.assertIn("environment: JBH Sandbox", workflow)
        self.assertIn("secrets.JBH_SANDBOX_CLOUDFLARE_API_TOKEN", workflow)
        self.assertNotIn("wrangler.frontdoor.toml", workflow)
        self.assertNotIn("environment: Production", workflow)


if __name__ == "__main__":
    unittest.main()
