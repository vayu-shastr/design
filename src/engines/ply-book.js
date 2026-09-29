const ORIENTATIONS=new Set([0,45,-45,90]);
export function createPly({id,patchId,materialId,orientationDeg,thicknessMm,quantity=1,side="BOTH",clockingDeg=0,overlapMm=0,termination="STAGGERED",surface="OML",layupOrder=null,
  plyCutId="",toolSide="",layupDatum="",startStationMm=null,endStationMm=null,dropDistanceMm=null,staggerPositionMm=null,featherLengthMm=null,debulkAfter=false}){
  const order=layupOrder==null||layupOrder===""?null:Number(layupOrder);
  const optionalNumber=v=>v==null||v===""?null:Number(v);
  const ply={id:String(id||""),patchId:String(patchId||""),materialId:String(materialId||""),orientationDeg:Number(orientationDeg),thicknessMm:Number(thicknessMm),quantity:Number(quantity),side:String(side),clockingDeg:Number(clockingDeg),overlapMm:Number(overlapMm),termination:String(termination),surface:String(surface),layupOrder:order,
    plyCutId:String(plyCutId||""),toolSide:String(toolSide||""),layupDatum:String(layupDatum||""),
    startStationMm:optionalNumber(startStationMm),endStationMm:optionalNumber(endStationMm),dropDistanceMm:optionalNumber(dropDistanceMm),
    staggerPositionMm:optionalNumber(staggerPositionMm),featherLengthMm:optionalNumber(featherLengthMm),debulkAfter:Boolean(debulkAfter)};
  const errors=validatePly(ply);
  if(errors.length)throw new Error(errors.join("; "));
  return ply;
}
export function validatePly(p){
  const e=[];
  if(!p?.id)e.push("ply id required");
  if(!p?.patchId)e.push("patch id required");
  if(!p?.materialId)e.push("material id required");
  if(!ORIENTATIONS.has(Number(p?.orientationDeg)))e.push("orientation must be 0/+45/-45/90");
  if(!(Number(p?.thicknessMm)>0))e.push("positive thickness required");
  if(!(Number(p?.quantity)>=1))e.push("quantity >=1 required");
  if(!["LEFT","RIGHT","BOTH"].includes(String(p?.side)))e.push("side must be LEFT/RIGHT/BOTH");
  if(!["OML","IML","MID"].includes(String(p?.surface)))e.push("surface must be OML/IML/MID");
  if(p?.layupOrder!=null&&(!Number.isInteger(Number(p.layupOrder))||Number(p.layupOrder)<1))e.push("layup order must be a positive integer");
  for(const k of ["startStationMm","endStationMm","dropDistanceMm","staggerPositionMm","featherLengthMm"]){
    if(p?.[k]!=null&&(!Number.isFinite(Number(p[k]))||Number(p[k])<0))e.push(k+" must be a non-negative number");
  }
  if(p?.startStationMm!=null&&p?.endStationMm!=null&&Number(p.endStationMm)<Number(p.startStationMm))e.push("endStationMm must be >= startStationMm");
  return e;
}
export function createPlyBook({configurationId,revision="Rev-1",plies=[]}){
  const clean=plies.map(p=>createPly(p));
  return {schema:"VYNDI_PLY_BOOK_V1",configurationId:String(configurationId||"UNSET"),revision,plies:clean,status:"DEVELOPMENT",updatedAt:new Date().toISOString()};
}
export function addPly(book,ply){return {...book,plies:[...(book.plies||[]),createPly(ply)],updatedAt:new Date().toISOString()};}
export function updatePly(book,id,patch){
  let found=false;
  const plies=(book.plies||[]).map(p=>{if(p.id!==id)return p;found=true;return createPly({...p,...patch,id:p.id});});
  if(!found)throw new Error("Ply not found: "+id);
  return {...book,plies,updatedAt:new Date().toISOString()};
}
export function removePly(book,id){return {...book,plies:(book.plies||[]).filter(p=>p.id!==id),updatedAt:new Date().toISOString()};}
export function summarizePlyBook(book){
  const rows=book?.plies||[],byPatch={},byMaterial={},byOrientation={};
  let totalThicknessMm=0,totalPlyCount=0;
  for(const p of rows){
    const q=Number(p.quantity||1),t=Number(p.thicknessMm)*q;
    totalThicknessMm+=t;totalPlyCount+=q;
    byPatch[p.patchId]=(byPatch[p.patchId]||0)+t;
    byMaterial[p.materialId]=(byMaterial[p.materialId]||0)+q;
    byOrientation[p.orientationDeg]=(byOrientation[p.orientationDeg]||0)+q;
  }
  return {totalRows:rows.length,totalPlyCount,totalThicknessMm,byPatch,byMaterial,byOrientation};
}
export function plyBookToCsv(book){
  const head=["id","patchId","materialId","orientationDeg","thicknessMm","quantity","side","layupOrder","clockingDeg","overlapMm","termination","surface","plyCutId","toolSide","layupDatum","startStationMm","endStationMm","dropDistanceMm","staggerPositionMm","featherLengthMm","debulkAfter"];
  const rows=(book.plies||[]).map(p=>head.map(k=>JSON.stringify(p[k]??"")).join(","));
  return [head.join(","),...rows].join("\n");
}
