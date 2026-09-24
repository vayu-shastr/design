export const NDT_METHODS=["VISUAL","TAP","ULTRASONIC","CT","THERMOGRAPHY","DIMENSIONAL"];
function evidenceOk(row){return Array.isArray(row?.evidence)&&row.evidence.some(x=>String(x||"").trim());}
export function createInspection({id,zone,method,criterion,result="NOT_RUN",evidence=[]}){
  if(!id||!zone)throw new Error("inspection id and zone required");
  if(!NDT_METHODS.includes(method))throw new Error("unsupported NDT method");
  if(["PASS","NCR_ACCEPTED"].includes(String(result))&&!evidenceOk({evidence}))throw new Error("QC/NDT pass disposition requires evidence");
  return {id,zone,method,criterion:String(criterion||""),result,evidence};
}
export function qcRegister(items=[]){return {schema:"VYNDI_QC_NDT_V1",items:items.map(createInspection),status:"DEVELOPMENT"};}
export function qcDisposition(register){
  const rows=(register.items||[]).map(x=>({...x,evidenceOk:evidenceOk(x),effectiveResult:["PASS","NCR_ACCEPTED"].includes(x.result)&&!evidenceOk(x)?"EVIDENCE_REQUIRED":x.result}));
  const failed=rows.filter(x=>x.effectiveResult==="FAIL");
  const open=rows.filter(x=>!["PASS","FAIL","NCR_ACCEPTED"].includes(x.effectiveResult));
  return {status:failed.length?"FAIL":open.length?"PARTIAL":"PASS",failed:failed.map(x=>x.id),open:open.map(x=>x.id),rows};
}
export function defectRecord({id,zone,type,sizeMm,severity,evidence=[]}){
  return {id,zone,type,sizeMm:Number(sizeMm),severity,evidence,status:"OPEN_NCR"};
}
