export const NDT_METHODS=["VISUAL","TAP","ULTRASONIC","CT","THERMOGRAPHY","DIMENSIONAL"];
export function createInspection({id,zone,method,criterion,result="NOT_RUN",evidence=[]}){
  if(!id||!zone)throw new Error("inspection id and zone required");
  if(!NDT_METHODS.includes(method))throw new Error("unsupported NDT method");
  return {id,zone,method,criterion:String(criterion||""),result,evidence};
}
export function qcRegister(items=[]){return {schema:"VYNDI_QC_NDT_V1",items:items.map(createInspection),status:"DEVELOPMENT"};}
export function qcDisposition(register){
  const failed=register.items.filter(x=>x.result==="FAIL");
  const open=register.items.filter(x=>!["PASS","FAIL","NCR_ACCEPTED"].includes(x.result));
  return {status:failed.length?"FAIL":open.length?"PARTIAL":"PASS",failed:failed.map(x=>x.id),open:open.map(x=>x.id)};
}
export function defectRecord({id,zone,type,sizeMm,severity,evidence=[]}){
  return {id,zone,type,sizeMm:Number(sizeMm),severity,evidence,status:"OPEN_NCR"};
}
