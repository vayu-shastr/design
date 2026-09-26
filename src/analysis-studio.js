import {screenPlySamples,adjustmentGuidance} from "./engines/ply-screening.js";

const $=id=>document.getElementById(id);
export function initAnalysisStudio({getSource,getSuiteState,getCadStatus}){
  let screening=null;
  const room=$("analysisStudio");
  function clear(reason="UNSOLVED · Geometry or CAD changed; import matching solver evidence again."){
    screening=null;
    $("plyScreenStatus").textContent=reason;
    render();
  }
  function render(){
    const data=screening,fill=$("plyGaugeFill");
    $("plyGaugeValue").textContent=data?data.peak.toFixed(3):"—";
    fill.style.width=data?`${Math.max(0,Math.min(100,data.peak/1.2*100))}%`:"0%";
    $("plyGaugeCaption").textContent=data
      ?`Tsai–Wu ${Math.max(...data.samples.map(x=>x.tsaiWu)).toFixed(3)} · Hashin ${Math.max(...data.samples.map(x=>x.hashin)).toFixed(3)} · ${data.source.load_case} · ${data.peak>=1?"initiation threshold exceeded":data.peak>=.8?"above 0.80 review target":"below 0.80 review target"}. Screening only.`
      :"Awaiting solver evidence. 0.80 is a review target, not a design optimum.";
    const hotspots=$("plyHotspots");
    if(data)hotspots.replaceChildren(...data.samples.slice(0,20).map((p,i)=>{
      const div=document.createElement("div");div.className="room-hotspot";
      div.textContent=`${i+1}. ${p.region} · ply ${p.ply} · element ${p.elementId} · σ₁ ${p.stress.sigma1.toFixed(1)} / σ₂ ${p.stress.sigma2.toFixed(1)} / τ₁₂ ${p.stress.tau12.toFixed(1)} MPa · TW ${p.tsaiWu.toFixed(3)} / Hashin ${p.hashin.toFixed(3)} (${p.direction})`;
      return div;
    }));
    else hotspots.textContent="No region, element or ply established.";
    $("plyAdjustment").textContent=adjustmentGuidance(data?.worst);
    const suite=getSuiteState?.()||{};
    $("roomFeaState").textContent=`FEA: ${suite.feaResult?"solver result present for review":"no accepted solver result"} · CLT: ${suite.laminateAnalysis?.status||"not solved"} · CAD: ${getCadStatus()}.`;
    $("roomCfdState").textContent=`CFD: ${suite.cfdResult?.rows?.length??0} imported rows; flow solution and test correlation require independent review.`;
    $("roomNdtState").textContent=`QC/NDT: ${suite.qc?.items?.length??0} registered inspections. Verify method capability, criteria and physical evidence.`;
  }
  $("openAnalysisStudio").addEventListener("click",()=>{room.hidden=false;render();$("closeAnalysisStudio").focus();});
  $("closeAnalysisStudio").addEventListener("click",()=>{room.hidden=true;$("openAnalysisStudio").focus();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!room.hidden)$("closeAnalysisStudio").click();});
  document.querySelectorAll(".room-tab").forEach(btn=>btn.addEventListener("click",()=>{
    document.querySelectorAll(".room-tab").forEach(t=>t.classList.toggle("active",t===btn));
    document.querySelectorAll("[data-room-panel]").forEach(p=>p.hidden=p.dataset.roomPanel!==btn.dataset.room);
    render();
  }));
  $("plyScreenTemplate").addEventListener("click",()=>{
    const source=getSource();
    const template={source:{configuration:source.configuration,size:source.size,cad_file:source.cadFile||"REPLACE_WITH_LOADED_STEP_FILENAME",
      geometry_fingerprint:source.cadSha256||"",mesh_fingerprint:"",load_case:"",material_revision:"",solver:"",units:"MPa"},
      plies:[{region:"",ply:"",element_id:"",strength_source:"",stress:{sigma1:null,sigma2:null,tau12:null},
        strength:{Xt:null,Xc:null,Yt:null,Yc:null,S:null,F12:null}}]};
    const url=URL.createObjectURL(new Blob([JSON.stringify(template,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="VAYU_PLY_SCREEN_INPUT_TEMPLATE.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  $("plyScreenFile").addEventListener("change",async e=>{
    const file=e.target.files?.[0];if(!file)return;
    try{
      if(getCadStatus()!=="SOLVED")throw new Error("Matching CAD must be loaded and current");
      const result=screenPlySamples(JSON.parse(await file.text()),getSource());
      screening=result;
      $("plyScreenStatus").textContent=`SCREENING · ${file.name} · ${result.samples.length} ply samples; supplier allowables and solver mesh mapping require engineering review.`;
      render();
    }catch(err){clear(`IMPORT BLOCKED · ${err.message}`);}
    finally{e.target.value="";}
  });
  render();
  return {render,clear};
}
