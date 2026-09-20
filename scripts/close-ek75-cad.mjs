import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

const stamp=()=>new Date().toISOString().replace(/[:.]/g,"-");
const localApp=process.env.LOCALAPPDATA || path.join(os.homedir(),"AppData","Local");
const configPath=process.env.VAYU_BRIDGE_CONFIG || path.join(localApp,"VAYU","EngineeringCopilot_v061","bridge_config.json");
if(!fs.existsSync(configPath)){
  throw new Error("VAYU bridge config not found: "+configPath+" — start the Fusion VAYU Engineering Copilot v0.6.1 add-in first.");
}
const cfg=JSON.parse(await fsp.readFile(configPath,"utf8"));
const host=process.env.VAYU_BRIDGE_HOST || cfg.host || "127.0.0.1";
const port=Number(process.env.VAYU_BRIDGE_PORT || cfg.port || 8792);
const token=process.env.VAYU_BRIDGE_TOKEN || cfg.token;
if(!token) throw new Error("Bridge token missing from config/environment.");
const base=(process.env.VAYU_BRIDGE_URL || `http://${host}:${port}`).replace(/\/$/,"");
const evidenceDir=path.resolve(process.env.EK75_EVIDENCE_DIR || "evidence");
await fsp.mkdir(evidenceDir,{recursive:true});
const framePath=path.resolve(process.env.EK75_FRAME_STEP || path.join(evidenceDir,"VELOXIS_R539_EK75_M_FRAME.step"));
const forkPath=path.resolve(process.env.EK75_FORK_STEP || path.join(evidenceDir,"VELOXIS_R539_EK75_M_FORK.step"));
const reportPath=path.join(evidenceDir,`EK75_CAD_CLOSURE_${stamp()}.json`);

const headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"};
async function getJson(url,auth=false){
  const r=await fetch(url,{headers:auth?headers:undefined,signal:AbortSignal.timeout(30000)});
  const body=await r.json().catch(()=>({}));
  if(!r.ok||body.ok===false) throw new Error(`GET ${url} failed HTTP ${r.status}: ${JSON.stringify(body)}`);
  return body;
}
async function command(command,args={},timeout=240000){
  const r=await fetch(base+"/command",{
    method:"POST",headers,body:JSON.stringify({command,args}),signal:AbortSignal.timeout(timeout)
  });
  const body=await r.json().catch(()=>({}));
  if(!r.ok||body.ok===false) throw new Error(`${command} failed HTTP ${r.status}: ${JSON.stringify(body)}`);
  return body;
}
function sha256(file){
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
function verifyStep(file){
  const run=spawnSync(process.execPath,["scripts/verify-step.mjs",file],{encoding:"utf8",cwd:process.cwd()});
  if(run.status!==0) throw new Error(`STEP verification failed for ${file}: ${run.stderr||run.stdout}`);
  const text=(run.stdout||"").trim();
  const first=text.indexOf("{"), last=text.lastIndexOf("}");
  return first>=0&&last>first?JSON.parse(text.slice(first,last+1)):{status:"PASS",raw:text};
}

const evidence={
  evidence_id:"R539-EK75-CAD-CLOSURE",
  generated_at:new Date().toISOString(),
  bridge:{config_path:configPath,base_url:base,token_redacted:true},
  configuration:"VELOXIS Rev 5.3.9 Candidate E-K75 Size M",
  release_boundary:"DEVELOPMENT_ONLY_NOT_PRODUCTION_RELEASE",
  steps:{}
};
let failure=null;
try{
  evidence.steps.health=await getJson(base+"/health");
  evidence.steps.status_before=await getJson(base+"/status",true);
  evidence.steps.set_mode=await command("set_mode",{mode:"DEVELOP"});
  evidence.steps.generate=await command("run_r539_ek75_candidate",{},300000);
  evidence.steps.audit=await command("ek75_cad_audit_v061",{},240000);

  const auditResult=evidence.steps.audit?.result || {};
  if(auditResult.pass!==true || auditResult.development_execution_pass!==true){
    throw new Error("E-K75 CAD audit did not pass; STEP export is blocked. Status="+JSON.stringify(auditResult.status));
  }

  evidence.steps.export_frame=await command("export_step",{
    component:"VELOXIS_R539_CANDIDATE_E_K75_M",
    path:framePath
  });
  evidence.steps.export_fork=await command("export_step",{
    component:"R539_EK75_M_FORK_DEV",
    path:forkPath
  });

  if(!fs.existsSync(framePath)||!fs.existsSync(forkPath)) throw new Error("Bridge reported export but expected STEP file(s) are missing.");
  evidence.steps.verify_frame=verifyStep(framePath);
  evidence.steps.verify_fork=verifyStep(forkPath);
  evidence.artifacts={
    frame:{path:framePath,sha256:sha256(framePath),bytes:fs.statSync(framePath).size},
    fork:{path:forkPath,sha256:sha256(forkPath),bytes:fs.statSync(forkPath).size}
  };
  evidence.status="PASS_DEVELOPMENT_CAD_CLOSURE_SIZE_M";
  evidence.gates={
    size_m_brep:"CLOSED_FOR_DEVELOPMENT_IF_THIS_EVIDENCE_IS_REVIEWED",
    all_size_cad:"OPEN",
    production_release:"OPEN"
  };
}catch(err){
  failure=String(err?.stack||err);
  evidence.status="FAIL";
  evidence.error=failure;
}finally{
  try{ evidence.steps.status_after=await getJson(base+"/status",true); }catch(err){ evidence.status_after_error=String(err); }
  await fsp.writeFile(reportPath,JSON.stringify(evidence,null,2));
  console.log(JSON.stringify({status:evidence.status,report:reportPath,artifacts:evidence.artifacts||null},null,2));
}
if(failure) process.exit(1);
