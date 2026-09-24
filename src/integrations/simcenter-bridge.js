export class SimcenterBridge{
  constructor({baseUrl="http://127.0.0.1:8794",token=""}={}){this.baseUrl=baseUrl.replace(/\/$/,"");this.token=token;}
  headers(){return {"content-type":"application/json",...(this.token?{"authorization":"Bearer "+this.token}:{})};}
  async request(path,options={}){
    const r=await fetch(this.baseUrl+path,{...options,headers:{...this.headers(),...(options.headers||{})}});
    if(!r.ok)throw new Error(`Simcenter bridge ${r.status}: ${await r.text()}`);
    return r.headers.get("content-type")?.includes("json")?r.json():r.text();
  }
  health(){return this.request("/health");}
  prepare(caseManifest){return this.request("/cases",{method:"POST",body:JSON.stringify(caseManifest)});}
  run(caseId){return this.request(`/cases/${encodeURIComponent(caseId)}/run`,{method:"POST"});}
  result(caseId){return this.request(`/cases/${encodeURIComponent(caseId)}/result`);}
}
export function buildSimcenterStructuralCase({configurationId,geometryFingerprint,meshRef,materialRef,loadCases=[]}){
  return {
    schema:"VYNDI_SIMCENTER_STRUCTURAL_V1",configurationId,geometryFingerprint,meshRef,materialRef,loadCases,
    requiredOutputs:["displacement","strain","sigma1","sigma2","tau12","failureIndex"],
    status:"PREPARED_NOT_RUN"
  };
}
