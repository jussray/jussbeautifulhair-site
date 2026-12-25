import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {observeTrustedBrowserConfig} from '../scripts/jbh-trusted-browser-config.mjs';
const sha='a'.repeat(40),base={GITHUB_REPOSITORY:'jussray/jussbeautifulhair-site',GITHUB_REF:'refs/heads/main',GITHUB_SHA:sha,EXPECTED_HEAD_SHA:sha,GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'2',JBH_PROOF_BROWSER_MODE:'cloudflare-cdp'};
const wf=readFileSync(new URL('../.github/workflows/shopify-headless-exact-head.yml',import.meta.url),'utf8').split('  production-proof:')[1];
test('missing trusted credentials block exact production and emit only safe evidence',()=>{
 const missing=observeTrustedBrowserConfig(base);assert.equal(missing.state,'blocked');assert.deepEqual(missing.blockers,['cloudflare_account_id_missing_or_invalid','browser_run_token_missing']);assert.equal(missing.sourceCommitSha,sha);assert.equal(missing.runId,'123');assert.equal(missing.runAttempt,'2');
 const fakeToken='fixture-only-not-real';const ready=observeTrustedBrowserConfig({...base,CLOUDFLARE_ACCOUNT_ID:'b'.repeat(32),CLOUDFLARE_BROWSER_RUN_TOKEN:fakeToken});assert.equal(ready.state,'configured');assert.equal(ready.providerVerified,false);assert.equal(ready.productionReceipt,false);assert.equal(ready.checkoutSubmitted,false);assert.ok(!JSON.stringify(ready).includes(fakeToken));assert.ok(!JSON.stringify(ready).includes('b'.repeat(32)));
 for(const input of [{...base,GITHUB_SHA:'c'.repeat(40)},{...base,JBH_PROOF_BROWSER_MODE:'local'},{...base,GITHUB_REF:'refs/heads/other'}])assert.equal(observeTrustedBrowserConfig(input).state,'blocked');
});
test('trusted production requires config before any browser proof and never falls back on missing credentials',()=>{
 assert.match(wf,/Require approved Browser Run configuration[\s\S]*?id: trusted_browser_config[\s\S]*?node scripts\/jbh-trusted-browser-config\.mjs/);
 assert.ok(wf.indexOf('Require approved Browser Run configuration')<wf.indexOf('Prove exact live SHA and branded front door'));
 assert.doesNotMatch(wf,/JBH_PROOF_BROWSER_MODE=local/);
 assert.match(wf,/steps\.trusted_browser_config\.outcome == 'success' && needs\.verify\.outputs\.commerce_provider == 'jusspay'/);
 assert.match(wf,/artifacts\/browser-config-preflight\//);
});
