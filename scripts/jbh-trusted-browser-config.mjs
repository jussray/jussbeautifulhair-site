import {mkdir,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const exactSha=/^[a-f0-9]{40}$/i,number=/^\d{1,20}$/;
export function observeTrustedBrowserConfig(env=process.env){
  const sha=env.EXPECTED_HEAD_SHA||"", identity=env.GITHUB_REPOSITORY==="jussray/jussbeautifulhair-site"&&env.GITHUB_REF==="refs/heads/main"&&exactSha.test(sha)&&sha===env.GITHUB_SHA&&number.test(env.GITHUB_RUN_ID||"")&&number.test(env.GITHUB_RUN_ATTEMPT||"");
  const blockers=[];
  if(!identity)blockers.push("release_identity_invalid");
  if(env.JBH_PROOF_BROWSER_MODE!=="cloudflare-cdp")blockers.push("trusted_browser_mode_required");
  if(!/^[a-f0-9]{32}$/i.test(String(env.CLOUDFLARE_ACCOUNT_ID||"").trim()))blockers.push("cloudflare_account_id_missing_or_invalid");
  if(!String(env.CLOUDFLARE_BROWSER_RUN_TOKEN||"").trim())blockers.push("browser_run_token_missing");
  return {schema:"jbh/trusted-browser-config-preflight@v1",state:blockers.length?"blocked":"configured",blockers,sourceCommitSha:identity?sha:null,runId:identity?env.GITHUB_RUN_ID:null,runAttempt:identity?env.GITHUB_RUN_ATTEMPT:null,providerVerified:false,productionReceipt:false,checkoutSubmitted:false};
}
async function main(){
 const result=observeTrustedBrowserConfig();
 await mkdir("artifacts/browser-config-preflight",{recursive:true});
 await writeFile("artifacts/browser-config-preflight/configuration.json",JSON.stringify(result,null,2)+"\n");
 if(result.state==="blocked"){console.error("JBH trusted production browser setup BLOCKED: "+result.blockers.join(", ")+". Configure the approved Production environment; no browser proof was attempted.");process.exitCode=1;}
 else console.log("JBH trusted browser configuration present; provider access and live proof remain unverified.");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error("JBH trusted browser configuration receipt could not be retained.");process.exitCode=1;});
