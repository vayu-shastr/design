const esc=v=>String(v??"");
const REQUIRED_BASE=["plyCutId","toolSide","layupDatum","startStationMm","endStationMm"];
function missingFor(row){
  const missing=REQUIRED_BASE.filter(k=>row[k]===null||row[k]===undefined||String(row[k]).trim()==="");
  if(String(row.termination)==="STAGGERED"){
    if(row.staggerPositionMm==null)missing.push("staggerPositionMm");
    if(row.dropDistanceMm==null)missing.push("dropDistanceMm");
  }
  if(String(row.termination)==="FEATHERED"){
    if(row.featherLengthMm==null)missing.push("featherLengthMm");
    if(row.dropDistanceMm==null)missing.push("dropDistanceMm");
  }
  return missing;
}
export function buildLayupInstructions(architecture,book){
  const sourceRows=new Map((book?.plies||[]).map(p=>[String(p.id),p]));
  const rows=[];
  for(const patch of architecture?.patches||[]){
    for(const side of ["LEFT","RIGHT"]){
      const stack=patch.stacks?.[side];
      if(!stack?.layers?.length)continue;
      const seen=new Set();
      for(const layer of stack.layers){
        if(seen.has(layer.sourcePlyId))continue;
        seen.add(layer.sourcePlyId);
        const src=sourceRows.get(String(layer.sourcePlyId))||{};
        const row={
          patchId:patch.patchId,side,orderStatus:stack.orderStatus,layupOrder:layer.layupOrder,
          plyId:layer.sourcePlyId,plyCutId:src.plyCutId||"",materialId:layer.materialId,
          orientationDeg:layer.orientationDeg,thicknessMm:layer.thicknessMm,quantity:Number(src.quantity||1),
          toolSide:src.toolSide||"",layupDatum:src.layupDatum||"",
          startStationMm:src.startStationMm??null,endStationMm:src.endStationMm??null,
          clockingDeg:layer.clockingDeg,overlapMm:layer.overlapMm,termination:layer.termination,
          dropDistanceMm:src.dropDistanceMm??null,staggerPositionMm:src.staggerPositionMm??null,
          featherLengthMm:src.featherLengthMm??null,debulkAfter:Boolean(src.debulkAfter)
        };
        row.missing=[...missingFor(row),...(stack.orderStatus==="VERIFIED_OML_TO_IML"?[]:["verifiedLayupOrder"])];
        row.status=row.missing.length?"INCOMPLETE":"READY_FOR_WORK_INSTRUCTION_REVIEW";
        rows.push(row);
      }
    }
  }
  const incomplete=rows.filter(r=>r.status==="INCOMPLETE");
  return {
    schema:"VYNDI_LAYUP_INSTRUCTIONS_V1",
    configurationId:architecture?.configurationId||book?.configurationId||"UNSET",
    revision:architecture?.revision||book?.revision||"UNSPECIFIED",
    status:rows.length&&!incomplete.length?"COMPLETE":"INCOMPLETE",
    rows,incompleteCount:incomplete.length
  };
}
export function layupInstructionsToCsv(plan){
  const head=["patchId","side","layupOrder","plyId","plyCutId","materialId","orientationDeg","thicknessMm","quantity","toolSide","layupDatum","startStationMm","endStationMm","clockingDeg","overlapMm","termination","dropDistanceMm","staggerPositionMm","featherLengthMm","debulkAfter","status","missing"];
  return [head.join(","),...(plan?.rows||[]).map(row=>head.map(k=>JSON.stringify(k==="missing"?(row.missing||[]).join("|"):row[k]??"")).join(","))].join("\n");
}
