// Development snapshot, not a signed engineering release or source of actuals.
export const THREAD_KEY='vaos.engineering.thread.v1';
const SCHEMA='VAOS_ENGINEERING_DEFINITION_V1';
const lock={productionAuthorized:false,releaseAuthorized:false,actuationAuthorized:false};
const own=(o,k)=>Object.hasOwn(o||{},k);
const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const str=(v,max=120)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f]/.test(v);
const num=v=>typeof v==='number'&&Number.isFinite(v);
const positive=v=>num(v)&&v>0;
const integer=v=>Number.isSafeInteger(v)&&v>0;
const invalid=why=>{throw Error(why)};
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/i.test(v);
const safeId=v=>str(v)&&!['__proto__','constructor','prototype'].includes(v);
function scalar(v){if(typeof v==='string'&&v.trim()!==''&&/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(v.trim()))return Number(v);return v}
const bound=(v,a,b)=>num(v)&&v>=a&&v<=b;
function modulus(raw,k){
 const fields=[['Pa',1],['MPa',1e6],['GPa',1e9]].filter(([u])=>own(raw,k+u));
 if(fields.length!==1||own(raw,k))invalid(k+' requires exactly one explicit unit suffix Pa/MPa/GPa');
 const [u,f]=fields[0],v=scalar(raw[k+u])*f;
 if(!bound(v,1,1e15)||!positive(scalar(raw[k+u])))invalid(k+' invalid');
 return v;
}
export function parseMaterial(raw){
 if(!record(raw))invalid('Material card required');
 const E1=modulus(raw,'E1'),E2=modulus(raw,'E2'),G12=modulus(raw,'G12'),nu12=scalar(raw.nu12);
 if(!bound(nu12,0,.999999)||nu12*E2/E1>=1)invalid('Invalid explicit Poisson ratio');
 return {E1,E2,G12,nu12,isTestOnly:true};
}
export function parseLayup(rows,materials){
 if(!Array.isArray(rows)||!rows.length||rows.length>256||!record(materials))invalid('Explicit physical ply rows required');
 const out=[];
 for(const r of rows){
  if(!record(r)||!own(r,'angleDeg')||!own(r,'thicknessMm')||!safeId(r.materialId)||!own(materials,r.materialId)||(own(r,'quantity')&&scalar(r.quantity)!==1))invalid('Ply requires angleDeg, thicknessMm and known materialId');
  const angleDeg=scalar(r.angleDeg),thicknessMm=scalar(r.thicknessMm);
  if(!bound(angleDeg,-360,360)||!bound(thicknessMm,.000001,100))invalid('Invalid ply angle/thickness');
  const m=materials[r.materialId];
  if(!record(m)||![m.E1,m.E2,m.G12].every(positive)||!bound(m.nu12,0,.999999)||m.nu12*m.E2/m.E1>=1)invalid('Invalid material');
  out.push({angleDeg,thicknessMm,materialId:r.materialId,material:{E1:m.E1,E2:m.E2,G12:m.G12,nu12:m.nu12,isTestOnly:true}});
 }
 return out;
}
function canonicalPly(r){
 if(!record(r)||![r.id,r.patchId,r.materialId].every(safeId)||!bound(r.orientationDeg,-360,360)||!bound(r.thicknessMm,.000001,100)||!integer(r.quantity)||r.quantity>256||!['LEFT','RIGHT','BOTH'].includes(r.side)||!['OML','MID','IML'].includes(r.surface)||(r.layupOrder!==null&&!integer(r.layupOrder)))invalid('Invalid physical ply row');
 const p={id:r.id,patchId:r.patchId,materialId:r.materialId,orientationDeg:r.orientationDeg,thicknessMm:r.thicknessMm,quantity:r.quantity,side:r.side,surface:r.surface,layupOrder:r.layupOrder};
 for(const k of ['plyCutId','toolSide','layupDatum','termination'])if(str(r[k]))p[k]=r[k];
 for(const k of ['startStationMm','endStationMm','clockingDeg','overlapMm','dropDistanceMm','staggerPositionMm','featherLengthMm'])if(num(r[k]))p[k]=r[k];
 if(typeof r.debulkAfter==='boolean')p.debulkAfter=r.debulkAfter;
 return p;
}
function canonicalBom(items){
 if(!Array.isArray(items)||items.length>500)invalid('Invalid BOM');
 const ids=new Set();
 return items.map(r=>{if(!record(r)||!safeId(r.id)||ids.has(r.id)||!integer(r.qty)||(r.massG!==null&&!positive(r.massG)))invalid('Invalid BOM row');ids.add(r.id);return {id:r.id,qty:r.qty,massG:r.massG,description:str(r.description,300)?r.description:r.id};});
}
function positiveMap(o,allowed){const out={};for(const [k,v] of Object.entries(o||{}))if(allowed.has(k)&&positive(v))out[k]=v;return out}
export function validateSourcePlyBook(s){
 if(!record(s)||!safeId(s.configurationId)||!safeId(s.revision))invalid('Configuration and revision required');
 const b=s.plyBook;
 if(b?.schema!=='VYNDI_PLY_BOOK_V1'||b.configurationId!==s.configurationId||!safeId(b.revision)||(!s.allowDistinctRevision&&b.revision!==s.revision&&s.scopeConfirmed!==true)||!Array.isArray(b.plies)||!b.plies.length||b.plies.length>2000)invalid('Ply Book identity mismatch or missing rows');
 const plies=b.plies.map(canonicalPly);
 if(new Set(plies.map(p=>p.id)).size!==plies.length||plies.reduce((n,p)=>n+p.quantity*(p.side==='BOTH'?2:1),0)>10000)invalid('Duplicate or excessive ply rows');
 return plies;
}
export function createDefinition(s){
 if(!safeId(s?.size))invalid('Size required');
 const plies=validateSourcePlyBook({...s,allowDistinctRevision:false});
 const ids=new Set(plies.map(p=>p.materialId)),patches=new Set(plies.map(p=>p.patchId)),materials={};
 for(const id of ids){
  const m=own(s.materialCards,id)?s.materialCards[id]:null;
  let elastic=null;try{elastic=parseMaterial(m)}catch{}
  materials[id]={elastic,prepregArealMassGm2:positive(m?.prepregArealMassGm2)?m.prepregArealMassGm2:null,resinSystem:str(m?.resinSystem)?m.resinSystem:null,source:str(m?.source,300)?m.source:null};
 }
 const bom=canonicalBom(s.bom?.items||[]);
 return {schema:SCHEMA,configurationId:s.configurationId,revision:s.revision,plyRevision:s.plyBook.revision,scopeConfirmed:s.scopeConfirmed===true,size:s.size,cadSha256:sha(s.cadSha256)?s.cadSha256.toLowerCase():null,plies,materials,bom,referencePatchAreasMm2:positiveMap(s.patchAreas,patches),densityGcm3:positiveMap(s.materialDensity,ids),status:'DEVELOPMENT',...lock};
}
function reconstructed(d){
 if(!record(d)||d.schema!==SCHEMA||d.status!=='DEVELOPMENT'||Object.keys(lock).some(k=>d[k]!==false))invalid('Invalid development authority');
 const cards={};
 for(const [id,m] of Object.entries(d.materials||{})){
  if(!safeId(id)||!record(m))invalid('Invalid material identity');
  const e=m.elastic;
  cards[id]={...(e?{E1Pa:e.E1,E2Pa:e.E2,G12Pa:e.G12,nu12:e.nu12}:{}),prepregArealMassGm2:m.prepregArealMassGm2,resinSystem:m.resinSystem,source:m.source};
 }
 return createDefinition({configurationId:d.configurationId,revision:d.revision,size:d.size,scopeConfirmed:d.scopeConfirmed,cadSha256:d.cadSha256,plyBook:{schema:'VYNDI_PLY_BOOK_V1',configurationId:d.configurationId,revision:d.plyRevision,plies:d.plies},materialCards:cards,bom:{items:d.bom},patchAreas:d.referencePatchAreasMm2,materialDensity:d.densityGcm3});
}
const stable=o=>Array.isArray(o)?o.map(stable):record(o)?Object.fromEntries(Object.keys(o).sort().map(k=>[k,stable(o[k])])):o;
const encode=o=>JSON.stringify(stable(o));
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
export async function sealDefinition(d){const canonical=reconstructed(d);if(encode(canonical)!==encode(d))invalid('Noncanonical definition');return {definition:canonical,sha256:await digest(encode(canonical))};}
export async function verifyDefinition(p){if(!record(p)||!sha(p.sha256))invalid('Snapshot digest missing');const d=reconstructed(p.definition);if(encode(d)!==encode(p.definition)||await digest(encode(d))!==p.sha256)invalid('Snapshot digest or schema mismatch');return d;}
const hold=reason=>({status:'HOLD',reason,...lock});
export function patchSchedule(d,patchId,side){
 if(!['LEFT','RIGHT'].includes(side))return hold('Select explicit patch side');
 const rows=d.plies.filter(p=>p.patchId===patchId&&(p.side===side||p.side==='BOTH'));
 if(!rows.length)return hold('No recorded stack');
 if(rows.some(p=>!integer(p.layupOrder))||new Set(rows.map(p=>p.layupOrder)).size!==rows.length)return hold('Unverified layup order');
 rows.sort((a,b)=>a.layupOrder-b.layupOrder);
 const rank={OML:0,MID:1,IML:2};
 if(rows[0].surface!=='OML'||rows.at(-1).surface!=='IML'||rows.some((p,i)=>i&&rank[p.surface]<rank[rows[i-1].surface]))return hold('Unverified OML to IML progression');
 if(rows.reduce((n,p)=>n+p.quantity,0)>256)return hold('CLT ply limit');
 const plies=[];
 for(const p of rows){
  const material=d.materials[p.materialId]?.elastic;
  if(!material)return hold('Missing explicit elastic constants: '+p.materialId);
  for(let i=0;i<p.quantity;i++)plies.push({angleDeg:p.orientationDeg,thicknessMm:p.thicknessMm,materialId:p.materialId,material:{...material},sourcePlyId:p.id});
 }
 return {status:'DEVELOPMENT',patchId,side,revision:d.revision,plies,thicknessMm:plies.reduce((n,p)=>n+p.thicknessMm,0),...lock};
}
export function patchInventory(d){
 const map=new Map();
 for(const p of d.plies)for(const side of p.side==='BOTH'?['LEFT','RIGHT']:[p.side]){
  const key=p.patchId+':'+side;
  if(!map.has(key))map.set(key,{key,patchId:p.patchId,side,plyCount:0,thicknessMm:0});
  const x=map.get(key);x.plyCount+=p.quantity;x.thicknessMm+=p.quantity*p.thicknessMm;
 }
 return [...map.values()];
}
export function manufacturingProjection(d,{areasMm2={},trimWastePct=null,starts=null,minutesPerPly=null,pricePerKg=null}={}){
 let net=0,gross=0,netMissing=0,grossMissing=0,totalPlies=0;
 const materialDemand={};
 for(const p of d.plies)for(const side of p.side==='BOTH'?['LEFT','RIGHT']:[p.side]){
  const area=areasMm2[p.patchId+':'+side],density=d.densityGcm3[p.materialId],areal=d.materials[p.materialId]?.prepregArealMassGm2;
  totalPlies+=p.quantity;
  if(positive(area)&&positive(density))net+=area*p.thicknessMm*p.quantity*density/1000;else netMissing++;
  if(positive(area)&&positive(areal)&&bound(trimWastePct,0,100)){
   const kg=area/1e6*areal/1000*p.quantity*(1+trimWastePct/100);
   gross+=kg;materialDemand[p.materialId]=(materialDemand[p.materialId]||0)+kg;
  }else grossMissing++;
 }
 const knownStarts=integer(starts)&&starts<=100000;
 const bomMassG=d.bom.length&&d.bom.every(p=>positive(p.massG))?d.bom.reduce((n,p)=>n+p.massG*p.qty,0):null;
 return {status:'DEVELOPMENT_SCENARIO',netCuredMassG:netMissing?null:net,grossPrepregKg:grossMissing?null:gross,monthlyPrepregKg:!grossMissing&&knownStarts?gross*starts:null,materialDemandKgPerUnit:grossMissing?null:materialDemand,bomMassG,physicalPlyCount:totalPlies,labourHours:knownStarts&&positive(minutesPerPly)?totalPlies*minutesPerPly*starts/60:null,monthlyMaterialCostInr:!grossMissing&&knownStarts&&positive(pricePerKg)?gross*starts*pricePerKg:null,gaps:{netRows:netMissing,grossRows:grossMissing,geometryHashMissing:!d.cadSha256},...lock};
}
export function compareDefinitions(a,b){
 const before=new Map(patchInventory(a).map(p=>[p.key,p])),after=new Map(patchInventory(b).map(p=>[p.key,p]));
 const changed=encode(a)!==encode(b);
 return {changed,patches:[...new Set([...before.keys(),...after.keys()])].map(k=>{const p=after.get(k)||before.get(k);return {patchId:p.patchId,side:p.side,deltaThicknessMm:(after.get(k)?.thicknessMm||0)-(before.get(k)?.thicknessMm||0)};}),invalidates:changed?['CLT','FEA','CFD','BOM','CURE','DES','QUALITY','COST','PASSPORT']:[],...lock};
}
