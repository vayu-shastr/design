function stable(v){if(Array.isArray(v))return v.map(stable);if(v&&typeof v==="object")return Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));return v;}
export function stableStringify(v){return JSON.stringify(stable(v));}
export function fingerprintEvidence(payload){
  const s=stableStringify(payload);let h=2166136261;
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
  return "fnv1a32-"+(h>>>0).toString(16).padStart(8,"0");
}
export function buildEvidencePacket({configurationId,revision,geometry,assembly,clearance,laminate,manufacturing,qc,validation,cfd,traceability,bom,mass,readiness}){
  const evidence={schema:"VYNDI_ENGINEERING_EVIDENCE_V1",configurationId,revision,geometry,assembly,clearance,laminate,manufacturing,qc,validation,cfd,traceability,bom,mass,readiness,releaseAuthority:"HUMAN_APPROVAL_REQUIRED"};
  const fingerprint=fingerprintEvidence(evidence);
  return {...evidence,createdAt:new Date().toISOString(),fingerprint};
}
export class VyndiOsEvidenceClient{
  constructor({baseUrl="",token=""}={}){this.baseUrl=baseUrl.replace(/\/$/,"");this.token=token;}
  async push(packet){
    if(!this.baseUrl)throw new Error("VYNDI OS evidence endpoint not configured");
    const r=await fetch(this.baseUrl+"/api/engineering/evidence",{method:"POST",headers:{"content-type":"application/json",...(this.token?{"authorization":"Bearer "+this.token}:{})},body:JSON.stringify(packet)});
    if(!r.ok)throw new Error("VYNDI OS evidence push failed: "+r.status+" "+await r.text());
    return r.json();
  }
}
