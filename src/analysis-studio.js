import {screenPlySamples,adjustmentGuidance} from "./engines/ply-screening.js";
import {screenLaminateAnalysis} from "./engines/analysis-feed.js";

const $=id=>document.getElementById(id);
export function initAnalysisStudio({getSource,getSuiteState,getCadStatus,onRecordEvidence=async()=>{}}){
  let importedScreening=null;
  let statusMessage="UNSOLVED · No matching solver ply results loaded.";
  const room=$("analysisStudio");

  function liveScreening(){
    if(importedScreening)return importedScreening;
    const suite=getSuiteState?.()||{};
    if(suite.feaResult?.plies&&suite.feaResult?.source){
      try{return {...screenPlySamples(suite.feaResult,getSource()),sourceType:"FEA"};}catch{}
    }
    if(suite.laminateAnalysis){
      try{return screenLaminateAnalysis(suite.laminateAnalysis,{loadCase:"CLT current load vector",materialRevision:"CURRENT_WORKBENCH"});}catch{}
    }
    return null;
  }
  function clear(reason="UNSOLVED · Geometry or CAD changed; import matching solver evidence again."){
    importedScreening=null;statusMessage=reason;render();
  }

  async function screeningEvidenceRecord(data){
    if(!data)throw new Error("no screening result is available to record");
    const source=getSource?.()||{},worst=data.worst||data.samples?.[0]||null;
    const payload={
      schema:"VYNDI_ANALYSIS_SCREENING_EVIDENCE_V1",
      sourceType:data.sourceType||"SCREENING",
      configuration:source.configuration||null,size:source.size||null,cadFile:source.cadFile||null,
      cadGeometryFingerprint:source.cadSha256||null,
      meshFingerprint:data.source?.mesh_fingerprint||null,
      loadCase:data.source?.load_case||null,
      materialRevision:data.source?.material_revision||null,
      criteria:["Tsai-Wu","Hashin 2D"],
      governing:worst?{region:worst.region,ply:worst.ply,elementId:worst.elementId,tsaiWu:worst.tsaiWu,hashin:worst.hashin,direction:worst.direction}:null,
      peak:data.peak,
      sampleCount:data.samples?.length||0
    };
    const bytes=new TextEncoder().encode(JSON.stringify(payload));
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    return {
      id:"ANL-"+hash.slice(0,12).toUpperCase(),hash,
      ref:(data.sourceType||"SCREENING")+" · "+(data.source?.load_case||"current load"),
      status:"SCREENING_ONLY",
      note:"Recorded analysis screening; not physical certification or production release evidence.",
      metadata:payload
    };
  }
  function render(){
    const data=liveScreening(),fill=$("plyGaugeFill");
    if(!importedScreening&&data?.sourceType==="CLT")statusMessage="CLT SCREENING · Live Workbench laminate stresses are feeding this view directly. No 3D hotspot is implied.";
    else if(!importedScreening&&data?.sourceType==="FEA")statusMessage="FEA SCREENING · Live accepted ply-local solver evidence is feeding this view.";
    $("plyScreenStatus").textContent=statusMessage;
    $("plyGaugeValue").textContent=data?data.peak.toFixed(3):"—";
    fill.style.width=data?`${Math.max(0,Math.min(100,data.peak/1.2*100))}%`:"0%";
    $("plyGaugeCaption").textContent=data
      ?`${data.sourceType||"IMPORTED"} · Tsai–Wu ${Math.max(...data.samples.map(x=>x.tsaiWu)).toFixed(3)} · Hashin ${Math.max(...data.samples.map(x=>x.hashin)).toFixed(3)} · ${data.source.load_case} · ${data.peak>=1?"initiation threshold exceeded":data.peak>=.8?"above 0.80 review target":"below 0.80 review target"}. Screening only.`
      :"Awaiting solver or CLT evidence. 0.80 is a review target, not a design optimum.";
    const hotspots=$("plyHotspots");
    if(data)hotspots.replaceChildren(...data.samples.slice(0,20).map((p,i)=>{
      const div=document.createElement("div");div.className="room-hotspot";
      const face=p.face?"face "+p.face+" · ":"";
      div.textContent=`${i+1}. ${p.region} · ply ${p.ply} · ${face}element ${p.elementId} · σ₁ ${p.stress.sigma1.toFixed(1)} / σ₂ ${p.stress.sigma2.toFixed(1)} / τ₁₂ ${p.stress.tau12.toFixed(1)} MPa · TW ${p.tsaiWu.toFixed(3)} / Hashin ${p.hashin.toFixed(3)} (${p.direction})`;
      return div;
    }));
    else hotspots.textContent="No region, element or ply established.";
    $("plyAdjustment").textContent=adjustmentGuidance(data?.worst)+(data?.sourceType==="CLT"?" CLT has no verified STEP/mesh location; use FEA mapping before geometric hotspot action.":"");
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
  $("recordAnalysisEvidence")?.addEventListener("click",async()=>{
    const out=$("analysisEvidenceStatus");
    try{
      const data=liveScreening();
      const record=await screeningEvidenceRecord(data);
      await onRecordEvidence(record);
      if(out)out.textContent=`RECORDED · ${record.id} · SHA-256 ${record.hash.slice(0,16)}… · SCREENING_ONLY`;
    }catch(err){
      if(out)out.textContent="Record blocked: "+err.message;
    }
  });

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
      importedScreening={...screenPlySamples(JSON.parse(await file.text()),getSource()),sourceType:"IMPORTED_FEA"};
      statusMessage=`SCREENING · ${file.name} · ${importedScreening.samples.length} ply samples; supplier allowables and solver mesh mapping require engineering review.`;
      render();
    }catch(err){clear(`IMPORT BLOCKED · ${err.message}`);}
    finally{e.target.value="";}
  });
  render();
  return {render,clear};
}
