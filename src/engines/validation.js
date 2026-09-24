export const VALIDATION_CASES=[
  "ISO4210_FRAME_FATIGUE_PEDALLING","ISO4210_FRAME_FATIGUE_HORIZONTAL","ISO4210_FRAME_IMPACT",
  "FORK_FATIGUE","FORK_IMPACT","BRAKE_MOUNT","BB_STIFFNESS","HEAD_TUBE_STIFFNESS","FIELD_RIDE"
];
export function createValidationMatrix({configurationId,cases={}}){
  return {schema:"VYNDI_VALIDATION_V1",configurationId,cases:Object.fromEntries(VALIDATION_CASES.map(id=>[id,{status:"NOT_RUN",evidence:[],...(cases[id]||{})}]))};
}
export function updateValidationCase(matrix,id,patch){
  if(!VALIDATION_CASES.includes(id))throw new Error("Unknown validation case "+id);
  return {...matrix,cases:{...matrix.cases,[id]:{...matrix.cases[id],...patch}}};
}
export function validationGate(matrix){
  const rows=VALIDATION_CASES.map(id=>({id,...matrix.cases[id]}));
  const fail=rows.filter(x=>x.status==="FAIL"),open=rows.filter(x=>!["PASS","WAIVED_WITH_AUTHORITY"].includes(x.status));
  return {status:fail.length?"FAIL":open.length?"PARTIAL":"PASS",failed:fail.map(x=>x.id),open:open.map(x=>x.id),rows};
}
export function correlateFeaPhysical({fea,physical}){
  const keys=["stiffness","peakStrain","deflection"],rows=[];
  for(const k of keys){
    const a=+fea?.[k],b=+physical?.[k];
    rows.push({metric:k,fea:Number.isFinite(a)?a:null,physical:Number.isFinite(b)?b:null,errorPct:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(b)>1e-12?(a-b)/b*100:null});
  }
  return {rows,status:rows.every(r=>r.errorPct!=null)?"COMPARABLE":"PARTIAL"};
}
