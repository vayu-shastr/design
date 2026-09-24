export const WORKSTREAMS=[
  ["WS01","Parametric component assembly"],
  ["WS02","Automated interference screening"],
  ["WS03","Toe-overlap sweep"],
  ["WS04","Ply Book / laminate editor"],
  ["WS05","CAD ↔ laminate ↔ FEA traceability"],
  ["WS06","Siemens NX / Simcenter bridge"],
  ["WS07","CFD case / result workflow"],
  ["WS08","Manufacturing engineering"],
  ["WS09","QC / NDT execution"],
  ["WS10","Physical validation"],
  ["WS11","Frame mass model"],
  ["WS12","BOM / component mass"],
  ["WS13","Revision graphical diff"],
  ["WS14","VYNDI OS evidence synchronization"],
  ["WS15","Release-readiness orchestration"]
];
function boolStatus(v,pass="READY",open="OPEN"){return v?pass:open;}
export function assessWorkstreamClosure(input={}){
  const rows=[
    {id:"WS01",software:"READY",evidence:boolStatus(input.assemblyReady)},
    {id:"WS02",software:"READY",evidence:input.interferenceStatus==="PASS"?"PASS":"OPEN"},
    {id:"WS03",software:"READY",evidence:input.toeStatus==="CLEAR"?"PASS":"OPEN"},
    {id:"WS04",software:"READY",evidence:input.plyRows>0?"PRESENT":"OPEN"},
    {id:"WS05",software:"READY",evidence:input.traceStatus==="PASS"?"PASS":"OPEN"},
    {id:"WS06",software:"READY",evidence:input.feaEvidence?"PRESENT":"OPEN"},
    {id:"WS07",software:"READY",evidence:input.cfdEvidence?"PRESENT":"OPEN"},
    {id:"WS08",software:"READY",evidence:input.manufacturingStatus==="PASS"?"PASS":"OPEN"},
    {id:"WS09",software:"READY",evidence:input.qcStatus==="PASS"?"PASS":"OPEN"},
    {id:"WS10",software:"READY",evidence:input.validationStatus==="PASS"?"PASS":"OPEN"},
    {id:"WS11",software:"READY",evidence:input.massComplete?"PASS":"OPEN"},
    {id:"WS12",software:"READY",evidence:input.bomComplete?"PASS":"OPEN"},
    {id:"WS13",software:"READY",evidence:input.revisionCompared?"PRESENT":"OPEN"},
    {id:"WS14",software:"READY",evidence:input.vyndiReceipt?"RECEIPT_CONFIRMED":"OPEN"},
    {id:"WS15",software:"READY",evidence:input.releaseStatus==="READY_FOR_HUMAN_RELEASE_REVIEW"?"PASS":"OPEN"}
  ].map(row=>({...row,label:WORKSTREAMS.find(x=>x[0]===row.id)?.[1]||row.id}));
  const softwareReady=rows.every(x=>x.software==="READY");
  const evidenceClosed=rows.every(x=>["PASS","PRESENT","RECEIPT_CONFIRMED"].includes(x.evidence));
  return {
    status:softwareReady?(evidenceClosed?"ALL_EVIDENCE_CLOSED":"SOFTWARE_CLOSED_EVIDENCE_OPEN"):"SOFTWARE_OPEN",
    softwareReady,
    evidenceClosed,
    rows,
    openEvidence:rows.filter(x=>!["PASS","PRESENT","RECEIPT_CONFIRMED"].includes(x.evidence)).map(x=>x.id)
  };
}
