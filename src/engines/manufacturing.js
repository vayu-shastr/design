export const MANUFACTURING_STAGES=[
  "TOOLING_STRATEGY","MOULD_SPLIT","CORE_MANDREL","PLY_KIT","LAYUP","DEBULK","INSERTS",
  "BAGGING","CURE","DEMOLD","TRIM_DRILL","BOND_ASSEMBLE","FINISH","QC_NDT"
];
export function createManufacturingPlan({configurationId,revision,stages={}}){
  return {
    schema:"VYNDI_MFG_PLAN_V1",configurationId,revision:revision||"DEVELOPMENT",
    stages:Object.fromEntries(MANUFACTURING_STAGES.map(id=>[id,{status:"OPEN",evidence:[],...(stages[id]||{})}])),
    status:"DEVELOPMENT"
  };
}
export function updateManufacturingStage(plan,id,patch){
  if(!MANUFACTURING_STAGES.includes(id))throw new Error("Unknown manufacturing stage "+id);
  return {...plan,stages:{...plan.stages,[id]:{...plan.stages[id],...patch}}};
}
export function manufacturingGate(plan){
  const rows=MANUFACTURING_STAGES.map(id=>({id,...plan.stages[id]}));
  const failed=rows.filter(x=>x.status==="FAIL");
  const open=rows.filter(x=>!["PASS","APPROVED"].includes(x.status));
  return {status:failed.length?"FAIL":open.length?"PARTIAL":"PASS",failed:failed.map(x=>x.id),open:open.map(x=>x.id),rows};
}
export function cureWindow({targetC,toleranceC=3,holdMin,pressureBar=null}){
  if(!Number.isFinite(+targetC)||!Number.isFinite(+holdMin))return {status:"BLOCKED",reason:"target temperature and hold required"};
  return {status:"DEVELOPMENT_PARAMETER",temperatureRangeC:[+targetC-Math.abs(+toleranceC),+targetC+Math.abs(+toleranceC)],holdMin:+holdMin,pressureBar:pressureBar==null?null:+pressureBar};
}
