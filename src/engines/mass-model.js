export function plyMass({areaMm2,thicknessMm,densityGcm3,quantity=1,wastePct=0}){
  const volumeMm3=Number(areaMm2)*Number(thicknessMm)*Number(quantity);
  const baseG=volumeMm3/1000*Number(densityGcm3);
  return baseG*(1+Number(wastePct)/100);
}
export function calculateLaminateMass({patches,plies,materials,wastePct=0}){
  const rows=[];let totalG=0;
  for(const ply of plies||[]){
    const patch=patches?.[ply.patchId];
    const mat=materials?.[ply.materialId];
    if(!patch||!Number.isFinite(+patch.areaMm2)||+patch.areaMm2<=0){rows.push({plyId:ply.id,status:"BLOCKED",reason:"positive patch area missing"});continue;}
    const density=mat?.densityGcm3;
    if(!Number.isFinite(+density)||+density<=0){rows.push({plyId:ply.id,status:"BLOCKED",reason:"positive material density missing"});continue;}
    const massG=plyMass({areaMm2:+patch.areaMm2,thicknessMm:+ply.thicknessMm,densityGcm3:+density,quantity:+(ply.quantity||1),wastePct});
    totalG+=massG;rows.push({plyId:ply.id,patchId:ply.patchId,massG,status:"ESTIMATED"});
  }
  const blocked=rows.filter(r=>r.status==="BLOCKED");
  return {status:blocked.length?"PARTIAL":"ESTIMATED",totalG,rows,blocked,wastePct,authority:"PLY_AREA_DENSITY_ESTIMATE"};
}
export function frameMassRollup({laminateMassG,insertsG=0,paintG=0,adhesiveG=0,hardwareG=0}){
  const totalG=[laminateMassG,insertsG,paintG,adhesiveG,hardwareG].reduce((s,v)=>s+Number(v||0),0);
  return {totalG,breakdown:{laminateMassG:Number(laminateMassG||0),insertsG:Number(insertsG||0),paintG:Number(paintG||0),adhesiveG:Number(adhesiveG||0),hardwareG:Number(hardwareG||0)},status:"ESTIMATED_NOT_RELEASE_MASS"};
}
