import {THREAD_KEY,createDefinition,sealDefinition,verifyDefinition,compareDefinitions} from './engineering-thread.mjs';
const by=(doc,id)=>doc.getElementById(id);
const number=el=>el&&el.value.trim()!==''?Number(el.value):null;
const format=v=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('en-IN',{maximumFractionDigits:4}):'—';
const store=()=>globalThis.sessionStorage;
async function loadStored(){const raw=store().getItem(THREAD_KEY);if(!raw)return null;if(raw.length>2_000_000)throw Error('Snapshot exceeds size limit');const packet=JSON.parse(raw);await verifyDefinition(packet);return packet;}
function saveFile(doc,packet){const url=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));const a=doc.createElement('a');a.href=url;a.download='VYNDI_engineering_definition.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function initDesignThread(getSource,doc=document){
 const button=by(doc,'engineeringThreadPublish'),download=by(doc,'engineeringThreadDownload'),status=by(doc,'engineeringThreadStatus');
 if(!button||!download||!status)return;
 let current=null;
 button.addEventListener('click',async()=>{
  button.disabled=true;download.disabled=true;current=null;
  try{
   const source=getSource();
   if(by(doc,'engineeringThreadScope')?.checked!==true)throw Error('Confirm geometry revision, ply revision and size scope first');
   const cards=Object.fromEntries(Object.entries(source.materialCards||{}).map(([id,m])=>[id,{
    // The VAEA integrated engineering suite explicitly declares MPa and mm.
    E1MPa:m?.E1,E2MPa:m?.E2,G12MPa:m?.G12,nu12:m?.v12,
    prepregArealMassGm2:m?.prepregArealMassGm2,resinSystem:m?.resinSystem,
    source:m?.provenance?.datasheetRef||m?.supplierCertificate||null
   }]));
   const packet=await sealDefinition(createDefinition({...source,scopeConfirmed:true,materialCards:cards}));
   let previous=null;try{previous=await loadStored()}catch{}
   const diff=previous?compareDefinitions(previous.definition,packet.definition):null;
   // Explicit publication in this tab only; no enterprise or network write.
   store().setItem(THREAD_KEY,JSON.stringify(packet));current=packet;download.disabled=false;
   status.textContent='DEVELOPMENT snapshot '+packet.definition.configurationId+' / '+packet.definition.revision+' · Ply '+packet.definition.plyRevision+' / '+packet.definition.size+' · '+packet.definition.plies.length+' source rows · SHA-256 '+packet.sha256.slice(0,16)+(diff?.changed?' · prior downstream results must be recomputed':'')+' · session-local, no release. Republish after edits.';
  }catch(e){status.textContent='HOLD — '+e.message+' · no new snapshot published.';}finally{button.disabled=false;}
 });
 download.addEventListener('click',()=>{if(current)saveFile(doc,current)});
}
