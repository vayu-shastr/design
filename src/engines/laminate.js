import {buildABD,solveLaminate,recoverPlyStresses} from "./clt.js";
import {evaluateFailure} from "./failure.js";
export function analyseLaminate({plies,loads,criterion="tsai-wu"}){
  const abd=buildABD(plies),solution=solveLaminate(abd,loads),points=recoverPlyStresses(abd,solution);
  const evaluated=points.map(p=>({...p,failure:evaluateFailure(p.stress12,p.material,criterion)}));
  const valid=evaluated.filter(p=>p.failure?.ok&&Number.isFinite(p.failure.FI));
  const governing=valid.sort((a,b)=>b.failure.FI-a.failure.FI)[0]||null;
  return {abd,solution,points:evaluated,governing,status:governing?(governing.failure.FI>=1?"FAIL":"PASS"):"BLOCKED"};
}
export function plyRequirementLabel(FI,{optimiseBelow=0.35,reinforceAbove=0.80}={}){
  if(!Number.isFinite(FI)) return "UNVERIFIED";
  if(FI>=1) return "CRITICAL";
  if(FI>=reinforceAbove) return "REINFORCE";
  if(FI<=optimiseBelow) return "OPTIMISE_REVIEW";
  return "BASE";
}
