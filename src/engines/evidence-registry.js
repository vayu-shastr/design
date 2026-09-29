export const EVIDENCE_DOMAINS=[
  "CAD","MATERIAL","FEA","CFD","LAMINATE","MANUFACTURING","QC_NDT","VALIDATION","TRACEABILITY","MASS","BOM","REVISION","VYNDI_OS"
];
export function createEvidenceRegistry(items=[]){
  return {schema:"VYNDI_EVIDENCE_REGISTRY_V1",items:items.map(normalizeEvidence)};
}
function normalizeEvidence(x){
  if(!x?.id)throw new Error("evidence id required");
  if(!EVIDENCE_DOMAINS.includes(String(x.domain)))throw new Error("unsupported evidence domain "+x.domain);
  return {
    id:String(x.id),domain:String(x.domain),type:String(x.type||"DOCUMENT"),
    ref:String(x.ref||""),hash:x.hash?String(x.hash):null,
    status:String(x.status||"ATTACHED"),note:String(x.note||""),
    metadata:x.metadata&&typeof x.metadata==="object"&&!Array.isArray(x.metadata)?JSON.parse(JSON.stringify(x.metadata)): {},
    createdAt:x.createdAt||new Date().toISOString()
  };
}
export function addEvidence(registry,item){
  const row=normalizeEvidence(item);
  if(registry.items.some(x=>x.id===row.id))throw new Error("duplicate evidence id "+row.id);
  return {...registry,items:[...registry.items,row]};
}
export function upsertEvidence(registry,item){
  const row=normalizeEvidence(item);
  const exists=(registry.items||[]).some(x=>x.id===row.id);
  return {...registry,items:exists?(registry.items||[]).map(x=>x.id===row.id?row:x):[...(registry.items||[]),row]};
}
export function evidenceFor(registry,domain){
  return (registry?.items||[]).filter(x=>x.domain===domain);
}
export function evidenceCoverage(registry,requiredDomains=[]){
  const rows=requiredDomains.map(domain=>{
    const items=evidenceFor(registry,domain);
    const accepted=items.filter(x=>["ACCEPTED","PASS","VERIFIED","ATTACHED"].includes(x.status));
    return {domain,count:items.length,accepted:accepted.length,status:accepted.length?"PRESENT":"OPEN"};
  });
  return {status:rows.every(x=>x.status==="PRESENT")?"PASS":"PARTIAL",rows,open:rows.filter(x=>x.status==="OPEN").map(x=>x.domain)};
}
