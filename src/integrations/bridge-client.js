const DEFAULT_BASE="http://127.0.0.1:8792";
export class VayuBridge{
  constructor({baseUrl=DEFAULT_BASE,token=""}={}){this.baseUrl=baseUrl.replace(/\/$/,"");this.token=token;}
  headers(){return this.token?{"Authorization":"Bearer "+this.token,"Content-Type":"application/json"}:{"Content-Type":"application/json"};}
  async health(){
    const r=await fetch(this.baseUrl+"/health"); if(!r.ok) throw new Error("Bridge health HTTP "+r.status); return r.json();
  }
  async status(){
    const r=await fetch(this.baseUrl+"/status",{headers:this.headers()}); if(!r.ok) throw new Error("Bridge status HTTP "+r.status); return r.json();
  }
  async command(command,args={}){
    const r=await fetch(this.baseUrl+"/command",{method:"POST",headers:this.headers(),body:JSON.stringify({command,args})});
    const body=await r.json().catch(()=>({}));
    if(!r.ok||body.ok===false) throw new Error(body.error||("Bridge HTTP "+r.status));
    return body;
  }
  async setDevelopMode(){return this.command("set_mode",{mode:"DEVELOP"});}
  async runEk75Candidate(args={}){return this.command("run_r539_ek75_candidate",args);}
  async auditEk75(args={}){return this.command("ek75_cad_audit_v061",args);}
  async exportStep(args={}){return this.command("export_step",args);}
}
export function sessionBridge(){
  const token=sessionStorage.getItem("vayu_bridge_token")||"";
  return new VayuBridge({token});
}
