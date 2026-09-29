import {tsaiWu,hashin2D} from "./failure.js";

export function screenLaminateAnalysis(laminateAnalysis,{loadCase="CLT current load vector",materialRevision="CURRENT_WORKBENCH"}={}){
  const points=laminateAnalysis?.points;
  if(!Array.isArray(points)||!points.length)throw new Error("CLT laminate analysis has no recoverable ply points");
  const samples=points.map((p,i)=>{
    const tw=tsaiWu(p.stress12,p.material),hashin=hashin2D(p.stress12,p.material);
    if(!tw.ok||!hashin.ok||!Number.isFinite(tw.FI)||!Number.isFinite(hashin.FI))throw new Error("CLT point "+(i+1)+" lacks controlled strengths/F12 for direct failure screening");
    const direction=hashin.governingMode==="fiber"?(p.stress12.sigma1>=0?"fibre tension":"fibre compression"):(p.stress12.sigma2>=0?"matrix tension":"matrix compression");
    return {
      region:laminateAnalysis.patchId?`${laminateAnalysis.patchId} ${laminateAnalysis.side||""}`.trim():"CLT laminate",ply:String(p.ply),elementId:`CLT-${p.ply}-${p.face}`,
      stress:p.stress12,tsaiWu:tw.FI,hashin:hashin.FI,mode:hashin.governingMode,direction,face:p.face
    };
  }).sort((a,b)=>Math.max(b.tsaiWu,b.hashin)-Math.max(a.tsaiWu,a.hashin));
  return {
    sourceType:"CLT",samples,worst:samples[0],peak:Math.max(samples[0].tsaiWu,samples[0].hashin),
    source:{load_case:loadCase,material_revision:materialRevision,solver:"VYNDI_CLT",units:"MPa"}
  };
}
