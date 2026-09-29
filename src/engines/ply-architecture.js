const TRACKED_FIELDS=["patchId","materialId","orientationDeg","thicknessMm","quantity","side","surface","layupOrder","clockingDeg","overlapMm","termination"];
const SURFACE_RANK={OML:0,MID:1,IML:2};

function finite(v,fallback=0){const n=Number(v);return Number.isFinite(n)?n:fallback;}
function cleanObject(value){return value&&typeof value==="object"&&!Array.isArray(value)?{...value}:{};}

export function normalizePlyBookPayload(payload){
  const source=payload&&typeof payload==="object"?payload:{};
  const plyBook=source.plyBook||source;
  if(plyBook?.schema!=="VYNDI_PLY_BOOK_V1"||!Array.isArray(plyBook?.plies))throw new Error("unsupported Ply Book JSON");
  return {
    plyBook:{
      schema:"VYNDI_PLY_BOOK_V1",
      configurationId:String(plyBook.configurationId||"UNSET"),
      revision:String(plyBook.revision||"UNSPECIFIED"),
      status:String(plyBook.status||"DEVELOPMENT"),
      plies:plyBook.plies.map(p=>({...p,layupOrder:p.layupOrder==null?null:Number(p.layupOrder)}))
    },
    patchAreas:cleanObject(source.patchAreas),
    materialDensity:cleanObject(source.materialDensity)
  };
}

function expandLayers(row){
  const quantity=Math.max(1,Math.trunc(finite(row.quantity,1)));
  return Array.from({length:quantity},(_,i)=>({
    layerId:quantity===1?String(row.id):`${row.id}.${i+1}`,
    sourcePlyId:String(row.id),
    sequenceWithinPly:i+1,
    patchId:String(row.patchId),
    materialId:String(row.materialId),
    orientationDeg:finite(row.orientationDeg),
    thicknessMm:finite(row.thicknessMm),
    side:String(row.side||"BOTH"),
    surface:String(row.surface||"OML"),
    layupOrder:row.layupOrder==null?null:Number(row.layupOrder),
    clockingDeg:finite(row.clockingDeg),
    overlapMm:finite(row.overlapMm),
    termination:String(row.termination||"STAGGERED")
  }));
}

function buildSideStack(layers,side){
  const selected=layers.filter(l=>l.side===side||l.side==="BOTH");
  const rowOrders=new Map();
  for(const layer of selected){
    if(!Number.isInteger(layer.layupOrder)||layer.layupOrder<1){
      return {side,layers:selected,orderStatus:"UNVERIFIED",orderReason:"Every applicable ply row requires a positive integer layupOrder before OML→IML order is governed."};
    }
    const prior=rowOrders.get(layer.layupOrder);
    if(prior&&prior!==layer.sourcePlyId){
      return {side,layers:selected,orderStatus:"UNVERIFIED",orderReason:`layupOrder ${layer.layupOrder} is assigned to multiple ply rows.`};
    }
    rowOrders.set(layer.layupOrder,layer.sourcePlyId);
  }
  const ordered=[...selected].sort((a,b)=>a.layupOrder-b.layupOrder||a.sequenceWithinPly-b.sequenceWithinPly||a.sourcePlyId.localeCompare(b.sourcePlyId));
  if(!ordered.length)return {side,layers:ordered,orderStatus:"EMPTY",orderReason:"No plies apply to this side."};
  const ranks=ordered.map(l=>SURFACE_RANK[l.surface]);
  const surfaceKnown=ranks.every(Number.isFinite);
  const monotonic=surfaceKnown&&ranks.every((r,i)=>i===0||r>=ranks[i-1]);
  if(!surfaceKnown||ordered[0].surface!=="OML"||ordered.at(-1).surface!=="IML"||!monotonic){
    return {side,layers:ordered,orderStatus:"UNVERIFIED",orderReason:"Explicit layupOrder exists, but surface progression must run monotonically from OML through optional MID plies to IML."};
  }
  return {side,layers:ordered,orderStatus:"VERIFIED_OML_TO_IML",orderReason:"Explicit layupOrder and OML→MID→IML surface progression verified."};
}

export function buildPlyArchitecture(book,{patchAreas={},materialDensity={}}={}){
  const normalized=normalizePlyBookPayload(book).plyBook;
  const patchMap=new Map();
  let totalPlyCount=0,totalNominalThicknessMm=0;
  for(const row of normalized.plies){
    const patchId=String(row.patchId||"");
    if(!patchMap.has(patchId))patchMap.set(patchId,{patchId,rows:[],layers:[],orientationCounts:{},materials:new Set(),surfaces:new Set(),sides:new Set(),terminations:new Set(),nominalThicknessMm:0});
    const patch=patchMap.get(patchId),layers=expandLayers(row);
    patch.rows.push({...row});patch.layers.push(...layers);
    for(const layer of layers){
      const key=String(layer.orientationDeg);
      patch.orientationCounts[key]=(patch.orientationCounts[key]||0)+1;
      patch.materials.add(layer.materialId);patch.surfaces.add(layer.surface);patch.sides.add(layer.side);patch.terminations.add(layer.termination);
      patch.nominalThicknessMm+=layer.thicknessMm;
      totalNominalThicknessMm+=layer.thicknessMm;totalPlyCount+=1;
    }
  }
  const patches=[...patchMap.values()].map(p=>({
    ...p,
    nominalThicknessMm:Number(p.nominalThicknessMm.toFixed(6)),
    areaMm2:Number.isFinite(Number(patchAreas[p.patchId]))?Number(patchAreas[p.patchId]):null,
    materials:[...p.materials],surfaces:[...p.surfaces],sides:[...p.sides],terminations:[...p.terminations],
    stacks:{LEFT:buildSideStack(p.layers,"LEFT"),RIGHT:buildSideStack(p.layers,"RIGHT")}
  }));
  return {
    schema:"VYNDI_PLY_ARCHITECTURE_V1",
    configurationId:normalized.configurationId,
    revision:normalized.revision,
    status:normalized.status,
    patchCount:patches.length,
    totalRowCount:normalized.plies.length,
    totalPlyCount,
    totalNominalThicknessMm:Number(totalNominalThicknessMm.toFixed(6)),
    patchAreas:{...patchAreas},materialDensity:{...materialDensity},
    patches
  };
}

function signature(row){return JSON.stringify(Object.fromEntries(TRACKED_FIELDS.map(k=>[k,row?.[k]??null])));}
function rowsById(architecture){
  const map=new Map();
  for(const patch of architecture?.patches||[])for(const row of patch.rows||[])map.set(String(row.id),row);
  return map;
}

export function comparePlyArchitectures(current,reference){
  const a=rowsById(current),b=rowsById(reference),added=[],removed=[],changed=[];
  for(const [id,row] of a){
    if(!b.has(id))added.push(row);
    else if(signature(row)!==signature(b.get(id)))changed.push({id,current:row,reference:b.get(id),fields:TRACKED_FIELDS.filter(k=>(row?.[k]??null)!==(b.get(id)?.[k]??null))});
  }
  for(const [id,row] of b)if(!a.has(id))removed.push(row);
  const byId=(x,y)=>String(x.id).localeCompare(String(y.id));
  added.sort(byId);removed.sort(byId);changed.sort((x,y)=>String(x.id).localeCompare(String(y.id)));
  return {
    schema:"VYNDI_PLY_ARCHITECTURE_DIFF_V1",
    currentRevision:current?.revision||"UNSPECIFIED",
    referenceRevision:reference?.revision||"UNSPECIFIED",
    status:added.length||removed.length||changed.length?"CHANGED":"UNCHANGED",
    added,removed,changed
  };
}
