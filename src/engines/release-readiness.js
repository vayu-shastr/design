export function releaseReadiness(input){
  const gates=[
    ["CAD",input.cad],
    ["CLEARANCE",input.clearance],
    ["MATERIAL",input.material],
    ["FEA",input.fea],
    ["LAMINATE",input.laminate],
    ["MANUFACTURING",input.manufacturing],
    ["QC_NDT",input.qc],
    ["VALIDATION",input.validation],
    ["TRACEABILITY",input.traceability]
  ].map(([id,value])=>({id,status:normalize(value)}));
  const blocked=gates.filter(g=>g.status!=="PASS");
  return {status:blocked.length?"NO_GO":"READY_FOR_HUMAN_RELEASE_REVIEW",gates,blocked:blocked.map(x=>x.id),note:"This engine never grants production release; it only determines whether evidence is complete enough for human review."};
}
function normalize(v){
  if(v===true)return "PASS";if(v===false||v==null)return "BLOCKED";
  const s=String(v?.status??v).toUpperCase();
  if(["PASS","VALIDATED","COMPLETE","ACCEPTED_FOR_DEVELOPMENT","READY"].includes(s))return "PASS";
  if(["FAIL","NO_GO"].includes(s))return "FAIL";
  return "BLOCKED";
}
