import {validateSourcePlyBook} from './engineering-thread.mjs';
import {renderPatchRequirements} from "./engineering-integration.mjs";
import {buildParametricAssembly,buildFrameInterferenceEnvelopes} from "./engines/assembly.js";
import {scanAssemblyInterferences} from "./engines/interference.js";
import {toeOverlapSweep} from "./engines/toe-overlap.js";
import {createPlyBook,addPly,updatePly,removePly,summarizePlyBook,plyBookToCsv} from "./engines/ply-book.js";
import {buildPlyArchitecture} from "./engines/ply-architecture.js";
import {createTraceGraph,addTraceNode,linkTrace,traceClosure,setTraceNodeVerification,setTraceLinkVerification} from "./engines/traceability.js";
import {calculateLaminateMass,frameMassRollup} from "./engines/mass-model.js";
import {defaultBikeBom,bomRollup,upsertBomItem} from "./engines/bom.js";
import {geometryRevisionDiff,overlayVectors} from "./engines/revision-diff.js";
import {buildCfdCase,validateCfdResult} from "./engines/cfd.js";
import {createManufacturingPlan,updateManufacturingStage,manufacturingGate,MANUFACTURING_STAGES} from "./engines/manufacturing.js";
import {qcRegister,createInspection,qcDisposition,NDT_METHODS} from "./engines/qc-ndt.js";
import {createValidationMatrix,updateValidationCase,validationGate,VALIDATION_CASES} from "./engines/validation.js";
import {SimcenterBridge,buildSimcenterStructuralCase,validateSimcenterResult} from "./integrations/simcenter-bridge.js";
import {buildEvidencePacket,VyndiOsEvidenceClient} from "./integrations/vyndios-evidence.js";
import {releaseReadiness} from "./engines/release-readiness.js";
import {analyseLaminate} from "./engines/laminate.js";
import controlledMaterials from "../config/materials.json";
import {qualifyMaterialCard,qualifyMaterialSet} from "./engines/material-qualification.js";
import {createTorayMaterialImportBundle} from "./integrations/toray-material-adapter.js";
import {EVIDENCE_DOMAINS,createEvidenceRegistry,addEvidence,upsertEvidence,evidenceCoverage} from "./engines/evidence-registry.js";
import {exportWorkspaceState,importWorkspaceState} from "./engines/workspace-state.js";
import {assessWorkstreamClosure} from "./engines/workstream-closure.js";
import {cadReleaseStatus} from "./engines/cad-authority.js";
import {normalizeVerifiedPatchMapping} from "./engines/patch-mapping.js";
import {buildLayupInstructions,layupInstructionsToCsv} from "./engines/layup-instructions.js";

const $=id=>document.getElementById(id);
const num=(id,fallback=0)=>Number($(id)?.value??fallback);
const text=(id,fallback="")=>String($(id)?.value??fallback);
function download(name,body,type="application/json"){
  const blob=new Blob([body],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),0);
}
function safe(v){return v==null?"—":String(v);}
function statusClass(v){const s=String(v||"").toUpperCase();return s.includes("PASS")||s.includes("CLEAR")||s.includes("COMPLETE")?"suite-ok":s.includes("FAIL")||s.includes("BLOCK")||s.includes("OVERLAP")?"suite-bad":"suite-warn";}

export function initEngineeringSuite({viewer,getPreview,getInputs,getState,getRevision,getConfigurationId,getCadMeta=()=>null,onValidatedFeaResult=()=>{},onHighlightMapping=()=>{}}){
  let assembly=null,interference=null,toe=null;
  let plyBook=createPlyBook({configurationId:getConfigurationId(),revision:getRevision(),plies:[]});
  let trace=createTraceGraph();
  let manufacturing=createManufacturingPlan({configurationId:getConfigurationId(),revision:getRevision()});
  let qc=qcRegister([]);
  let validation=createValidationMatrix({configurationId:getConfigurationId()});
  let bom=defaultBikeBom();
  let comparisonSnapshot=null,cfdResult=null,feaResult=null,simCaseId=null,laminateAnalysis=null,vyndiReceipt=null,verifiedMappings=null;
  let evidenceRegistry=createEvidenceRegistry([]);
  const patchAreas={},materialDensity={};
  let materialCards={...(controlledMaterials.cards||{})};
  let lastGeometryFingerprint=null;
  const WORKSPACE_LOCAL_KEY="vyndi-engineering-workspace-v1";

  function workspaceState(){
    return {
      configurationId:getConfigurationId(),
      revision:getRevision(),
      plyBook,trace,manufacturing,qc,validation,bom,
      comparisonSnapshot,cfdResult,feaResult,laminateAnalysis,vyndiReceipt,verifiedMappings,evidenceRegistry,
      patchAreas:{...patchAreas},materialDensity:{...materialDensity},materialCards
    };
  }

  function applyWorkspaceState(payload,{persist=true}={}){
    const ws=importWorkspaceState(payload);
    if(ws.configurationId!==getConfigurationId())throw new Error("workspace configuration mismatch");
    if(ws.plyBook)plyBook=ws.plyBook;
    if(ws.trace)trace=ws.trace;
    if(ws.manufacturing)manufacturing=ws.manufacturing;
    if(ws.qc)qc=ws.qc;
    if(ws.validation)validation=ws.validation;
    if(ws.bom)bom=ws.bom;
    comparisonSnapshot=ws.comparisonSnapshot||null;
    cfdResult=ws.cfdResult||null;
    feaResult=ws.feaResult||null;
    laminateAnalysis=ws.laminateAnalysis||null;
    vyndiReceipt=ws.vyndiReceipt||null;
    verifiedMappings=ws.verifiedMappings||null;
    evidenceRegistry=ws.evidenceRegistry||createEvidenceRegistry([]);
    Object.keys(patchAreas).forEach(k=>delete patchAreas[k]);
    Object.assign(patchAreas,ws.patchAreas||{});
    Object.keys(materialDensity).forEach(k=>delete materialDensity[k]);
    Object.assign(materialDensity,ws.materialDensity||{});
    materialCards={...(controlledMaterials.cards||{}),...(ws.materialCards||{})};
    if(comparisonSnapshot?.preview)viewer.updateRevisionGhost(comparisonSnapshot.preview,{visible:true});
    if(persist)persistWorkspace();
  }

  function persistWorkspace(){
    try{localStorage.setItem(WORKSPACE_LOCAL_KEY,JSON.stringify(exportWorkspaceState(workspaceState())));}catch{}
  }

  function restoreWorkspace(){
    try{
      const raw=localStorage.getItem(WORKSPACE_LOCAL_KEY);
      if(raw)applyWorkspaceState(JSON.parse(raw),{persist:false});
    }catch{}
  }

  function materialQualificationState(){
    const set=qualifyMaterialSet(materialCards);
    const used=[...new Set((plyBook.plies||[]).map(p=>p.materialId))];
    const usedRows=used.map(id=>({id,...qualifyMaterialCard(materialCards[id]||{})}));
    return {
      ...set,
      used:usedRows,
      usedQualified:used.length>0&&usedRows.every(x=>x.releaseReady)
    };
  }

  function snapshot(){
    const preview=getPreview(),inputs=getInputs();
    return {
      schema:"VYNDI_GEOMETRY_SNAPSHOT_V1",
      configurationId:getConfigurationId(),revision:getRevision(),
      createdAt:new Date().toISOString(),
      inputs:JSON.parse(JSON.stringify(inputs)),
      preview:JSON.parse(JSON.stringify(preview))
    };
  }
  function geometryFingerprint(){
    const p=getPreview();if(!p)return null;
    const s=JSON.stringify({nodes:p.nodes,dimensions:p.dimensions});let h=2166136261;
    for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
    return "geo-"+(h>>>0).toString(16).padStart(8,"0");
  }
  function invalidateTraceMappings(reason="geometry changed"){
    verifiedMappings=null;
    onHighlightMapping(null,"CLEAR");
    for(const node of trace.nodes.filter(n=>["CAD_PATCH","FEA_SET"].includes(n.kind))){
      trace=setTraceNodeVerification(trace,node.id,{verification:"UNVERIFIED",source:node.source,evidence:reason});
    }
    for(const link of trace.links.filter(l=>["APPLIES_TO","MESHED_AS"].includes(l.relation))){
      trace=setTraceLinkVerification(trace,{from:link.from,to:link.to,relation:link.relation,verification:"UNVERIFIED",evidence:reason});
    }
  }

  function refreshGeometry(){
    const preview=getPreview();if(!preview)return;
    const previousGeometryFingerprint=lastGeometryFingerprint;
    const tyre=num("tyreW",35);
    assembly=buildParametricAssembly({preview,config:{
      bb:{shellWidthMm:num("suiteBbWidth",85.5)},
      seatpost:{diameterMm:num("suiteSeatpostDia",27.2)},
      wheels:{tyreWidthMm:tyre,tyreHeightMm:num("tyreH",35),rimInternalMm:num("suiteRimInternal",25),rimDepthMm:num("suiteRimDepth",45)},
      axles:{front:{widthMm:num("suiteFrontAxle",100)},rear:{widthMm:num("suiteRearAxle",142)}},
      brakes:{frontRotorMm:num("suiteFrontRotor",160),rearRotorMm:num("suiteRearRotor",140)},
      cockpit:{stemLengthMm:num("suiteStemLength",90)},
      routing:{penetrationDiameterMm:num("suitePortDia",6)}
    }});
    interference=scanAssemblyInterferences({components:[...assembly.components,...buildFrameInterferenceEnvelopes(preview)]},{minimumGapMm:num("suiteMinGap",2)});
    toe=toeOverlapSweep({
      bb:preview.nodes.bb,frontAxle:preview.nodes.front,wheelRadius:preview.wheelRadius,
      crankLength:num("crank",170),tyreWidthMm:tyre,shoeLengthMm:num("suiteShoeLength",275),
      cleatFromHeelMm:num("suiteCleatHeel",165),shoeWidthMm:num("suiteShoeWidth",100)
    });
    lastGeometryFingerprint=geometryFingerprint();
    if(previousGeometryFingerprint&&lastGeometryFingerprint!==previousGeometryFingerprint)invalidateTraceMappings("geometry fingerprint changed");
    viewer.updateAssembly(assembly,{
      visible:$("suiteAssemblyVisible")?.checked!==false,
      showServiceEnvelopes:$("suiteServiceVisible")?.checked===true
    });
    viewer.updateToeOverlap(toe,{visible:$("suiteToeVisible")?.checked===true});
    render();
  }

  function plyArchitectureState(){
    const architecture=buildPlyArchitecture(plyBook,{patchAreas,materialDensity});
    const applicable=architecture.patches.flatMap(p=>["LEFT","RIGHT"].map(side=>({patchId:p.patchId,side,stack:p.stacks?.[side]}))).filter(x=>x.stack?.layers?.length);
    const verified=applicable.length>0&&applicable.every(x=>x.stack.orderStatus==="VERIFIED_OML_TO_IML");
    return {architecture,applicable,verified,status:verified?"VERIFIED":"UNVERIFIED"};
  }

  function layupInstructionState(){
    return buildLayupInstructions(plyArchitectureState().architecture,plyBook);
  }

  function formatMatrix(matrix){
    if(!Array.isArray(matrix))return "—";
    return matrix.map(row=>row.map(v=>Number(v).toExponential(4)).join("  ")).join("\n");
  }

  function recordAnalysisEvidence(record){
    if(!record?.id)throw new Error("analysis evidence id required");
    evidenceRegistry=upsertEvidence(evidenceRegistry,{
      id:record.id,domain:"LAMINATE",type:"ANALYSIS_SCREENING",ref:record.ref||"Analysis Studio",
      hash:record.hash||null,status:record.status||"SCREENING_ONLY",note:record.note||"",metadata:record.metadata||{}
    });
    render();return record.id;
  }

  function massState(){
    const mats={};
    const ids=new Set([...(plyBook.plies||[]).map(p=>p.materialId),...Object.keys(materialDensity)]);
    for(const id of ids){
      const card=materialCards[id]||{};
      const density=Number(materialDensity[id]||card.densityGcm3||card.density||0);
      mats[id]={densityGcm3:Number.isFinite(density)&&density>0?density:null};
    }
    const result=calculateLaminateMass({patches:Object.fromEntries(Object.entries(patchAreas).map(([k,v])=>[k,{areaMm2:v}])),plies:plyBook.plies,materials:mats,wastePct:num("suiteWastePct",0)});
    const roll=frameMassRollup({laminateMassG:result.totalG,insertsG:num("suiteInsertMass",0),paintG:num("suitePaintMass",0),adhesiveG:num("suiteAdhesiveMass",0),hardwareG:num("suiteHardwareMass",0)});
    return {result,roll};
  }

  function buildTraceForPly(p){
    const patchId=p.patchId,cadId="CAD:"+patchId,feaId="FEA:"+patchId,plyId="PLY:"+p.id;
    const ids=new Set(trace.nodes.map(n=>n.id));
    for(const n of [
      {id:patchId,kind:"PLY_PATCH",label:patchId},
      {id:cadId,kind:"CAD_PATCH",label:cadId,verification:"UNVERIFIED",source:"PLACEHOLDER_PATCH_MAPPING"},
      {id:feaId,kind:"FEA_SET",label:feaId,verification:"UNVERIFIED",source:"PLACEHOLDER_SOLVER_SET"},
      {id:plyId,kind:"EVIDENCE",label:p.id}
    ])if(!ids.has(n.id)){trace=addTraceNode(trace,n);ids.add(n.id);}
    const linkKey=(a,b,r)=>trace.links.some(x=>x.from===a&&x.to===b&&x.relation===r);
    if(!linkKey(patchId,cadId,"APPLIES_TO"))trace=linkTrace(trace,{from:patchId,to:cadId,relation:"APPLIES_TO",verification:"UNVERIFIED"});
    if(!linkKey(cadId,feaId,"MESHED_AS"))trace=linkTrace(trace,{from:cadId,to:feaId,relation:"MESHED_AS",verification:"UNVERIFIED"});
    if(!linkKey(patchId,plyId,"CONTAINS"))trace=linkTrace(trace,{from:patchId,to:plyId,relation:"CONTAINS",verification:"NOT_REQUIRED"});
  }

  function renderAssembly(){
    if(!$("suiteAssemblySummary"))return;
    const gov=interference?.governing;
    $("suiteAssemblySummary").innerHTML=
      `<div class="suite-kpis">
        <span><b>${assembly?.components?.length||0}</b> components</span>
        <span class="${statusClass(interference?.status)}"><b>${safe(interference?.status)}</b> interference</span>
        <span class="${statusClass(toe?.status)}"><b>${safe(toe?.status)}</b> toe screen</span>
      </div>
      <div class="suite-mini">Governing envelope: ${gov?gov.a+" ↔ "+gov.b+" · "+gov.gapMm.toFixed(2)+" mm":"—"}<br>
      Toe minimum: ${toe?.governing?toe.governing.clearanceMm.toFixed(1)+" mm @ crank "+toe.governing.crankDeg+"°, steer "+toe.governing.steeringDeg+"°":"—"}<br>
      Method: shape-aware component screening + 3D steering/crank sweep. Controlled supplier CAD remains release authority.</div>`;
    const clearanceCard=document.querySelector("#clearanceCard .diag-value");
    const clearanceCaption=document.querySelector("#clearanceCard .diag-caption");
    if(clearanceCard){
      const overall=interference?.status==="FAIL"||toe?.status==="OVERLAP"?"BLOCKED":interference?.status==="PASS"&&toe?.status==="CLEAR"?"SCREEN PASS":"CAD / INPUT REQUIRED";
      clearanceCard.textContent=overall;
      clearanceCard.classList.toggle("unsolved",overall!=="SCREEN PASS");
    }
    if(clearanceCaption)clearanceCaption.textContent=`Assembly screening: ${interference?.status||"UNSOLVED"} · toe: ${toe?.status||"UNSOLVED"}. Exact release still requires controlled CAD/configured components.`;
  }

  function renderPly(){
    if(!$("suitePlyRows"))return;
    renderPatchRequirements($("plyRequirementRows"),{plyBook,laminateAnalysis});
    if(!laminateAnalysis&&$("suiteLaminateAnalysis"))$("suiteLaminateAnalysis").textContent="UNSOLVED — run the selected patch-side laminate analysis.";
    const sum=summarizePlyBook(plyBook),mass=massState(),arch=plyArchitectureState();
    if($("suiteCltPatch")){
      const prior=$("suiteCltPatch").value;
      $("suiteCltPatch").innerHTML=arch.architecture.patches.map(p=>`<option value="${p.patchId}">${p.patchId}</option>`).join("");
      if(arch.architecture.patches.some(p=>p.patchId===prior))$("suiteCltPatch").value=prior;
    }
    $("suitePlyRows").innerHTML=(plyBook.plies.length?plyBook.plies.map(p=>`
      <div class="suite-row"><span>${p.id}</span><span>${p.patchId}</span><span>${p.materialId}</span><span>#${p.layupOrder??"?"} · ${p.orientationDeg}° × ${p.quantity}</span><button data-remove-ply="${p.id}">×</button></div>`).join(""):`<div class="suite-empty">No production ply schedule is assumed. Add controlled plies explicitly.</div>`);
    $("suitePlySummary").innerHTML=`Rows ${sum.totalRows} · ply count ${sum.totalPlyCount} · nominal t ${sum.totalThicknessMm.toFixed(3)} mm · mass ${mass.result.status==="PARTIAL"?"BLOCKED/PARTIAL":mass.roll.totalG.toFixed(1)+" g"} · layup order <b class="${statusClass(arch.status)}">${arch.status}</b>`;
    if($("suiteLaminateAnalysis")&&laminateAnalysis){
      const abd=laminateAnalysis.abd||{},gov=laminateAnalysis.governing;
      $("suiteLaminateAnalysis").innerHTML=
        `CLT status <b class="${statusClass(laminateAnalysis.status)}">${laminateAnalysis.status}</b> · ${laminateAnalysis.patchId||"—"} ${laminateAnalysis.side||""}<br>`+
        `${gov?`Governing ply ${gov.ply} ${gov.face} · FI ${Number(gov.failure.FI).toFixed(3)}`:"Failure index blocked until the selected material cards contain complete controlled strength data and Tsai-Wu F12 where required."}`+
        `<details class="abd-matrices"><summary>Full CLT matrices</summary>`+
        `<div class="matrix-block"><b>A (N/mm)</b><pre>${formatMatrix(abd.A)}</pre></div>`+
        `<div class="matrix-block"><b>B (N)</b><pre>${formatMatrix(abd.B)}</pre></div>`+
        `<div class="matrix-block"><b>D (N·mm)</b><pre>${formatMatrix(abd.D)}</pre></div>`+
        `<div class="matrix-block"><b>ABD</b><pre>${formatMatrix(abd.ABD)}</pre></div></details>`;
    }
    document.querySelectorAll("[data-remove-ply]").forEach(b=>b.onclick=()=>{plyBook=removePly(plyBook,b.dataset.removePly);laminateAnalysis=null;render();});
  }

  function renderMaterialQualification(){
    if(!$("suiteMaterialQualification"))return;
    const q=materialQualificationState();
    const used=q.used||[];
    $("suiteMaterialQualification").innerHTML=
      `Material set <b class="${statusClass(q.status)}">${q.status}</b> · qualified cards ${q.qualified.length}<br>`+
      (used.length?used.map(x=>`${x.id}: <b class="${statusClass(x.releaseReady?"PASS":"BLOCKED")}">${x.releaseReady?"QUALIFIED":"INCOMPLETE"}</b> · missing ${x.missing.join(", ")||"none"}`).join("<br>"):
      "No material is referenced by the current Ply Book.");
  }

  function renderEvidenceRegistry(){
    if(!$("suiteEvidenceRegistry"))return;
    const coverage=evidenceCoverage(evidenceRegistry,EVIDENCE_DOMAINS);
    $("suiteEvidenceRegistry").innerHTML=
      `Registry ${evidenceRegistry.items.length} item(s) · coverage <b class="${statusClass(coverage.status)}">${coverage.status}</b><br>`+
      (evidenceRegistry.items.slice(-8).map(x=>`${x.domain} · ${x.id} · ${x.status} · ${x.ref||"—"}`).join("<br>")||"No governed evidence references attached.");
  }

  function renderTrace(){
    if(!$("suiteTraceSummary"))return;
    const t=traceClosure(trace,{requireVerifiedMappings:true});
    const rows=verifiedMappings?.mappings||[];
    $("suiteTraceSummary").innerHTML=
      `<span class="${statusClass(t.status)}">${t.status}</span> · ${t.nodeCount} nodes · ${t.linkCount} links · isolated ${t.isolated.length}<br>`+
      `<span class="suite-mini">Mapping verification: ${t.unverifiedMappings?.length?`${t.unverifiedMappings.length} CAD/FEA mapping item(s) still UNVERIFIED`:"verified mapping evidence present"}</span>`+
      (rows.length?`<div class="mapping-actions">${rows.map(row=>`<div class="mapping-row"><span><b>${row.patchId}</b><small>${row.cadFaceSet} ↔ ${row.feaSet}</small></span><button data-highlight-cad="${row.patchId}">CAD highlight</button><button data-highlight-fea="${row.patchId}">FEA highlight</button></div>`).join("")}</div>`:"");
    document.querySelectorAll("[data-highlight-cad]").forEach(btn=>btn.onclick=()=>{
      const row=rows.find(x=>x.patchId===btn.dataset.highlightCad);if(row)onHighlightMapping(row,"CAD");
    });
    document.querySelectorAll("[data-highlight-fea]").forEach(btn=>btn.onclick=()=>{
      const row=rows.find(x=>x.patchId===btn.dataset.highlightFea);if(row)onHighlightMapping(row,"FEA");
    });
  }

  function renderMfg(){
    if(!$("suiteMfgSummary"))return;
    const m=manufacturingGate(manufacturing),q=qcDisposition(qc),v=validationGate(validation),layup=layupInstructionState();
    $("suiteMfgSummary").innerHTML=
      `Manufacturing <b class="${statusClass(m.status)}">${m.status}</b> · Layup instructions <b class="${statusClass(layup.status)}">${layup.status}</b> · QC/NDT <b class="${statusClass(q.status)}">${q.status}</b> · Validation <b class="${statusClass(v.status)}">${v.status}</b><br>`+
      `<span class="suite-mini">Layup rows ${layup.rows.length} · incomplete ${layup.incompleteCount}</span>`;
    if($("suiteLayupRows"))$("suiteLayupRows").innerHTML=layup.rows.length?layup.rows.map(r=>`<div class="suite-row"><span>${r.patchId} ${r.side}</span><span>#${r.layupOrder} ${r.plyId}</span><span>${r.plyCutId||"CUT ID ?"}</span><span class="${statusClass(r.status)}">${r.status}</span><span>${r.missing.join(", ")||"—"}</span></div>`).join(""):`<div class="suite-empty">No layup instruction rows yet.</div>`;
  }

  function renderBom(){
    if(!$("suiteBomSummary"))return;
    const r=bomRollup(bom),mass=massState();
    $("suiteBomSummary").innerHTML=`Known BOM mass ${r.knownMassG.toFixed(1)} g · unknown items ${r.unknownItems.length} · frame laminate estimate ${mass.result.status==="PARTIAL"?"PARTIAL":mass.roll.totalG.toFixed(1)+" g"}`;
  }

  function renderRevision(){
    if(!$("suiteRevisionSummary"))return;
    if(!comparisonSnapshot?.preview){$("suiteRevisionSummary").textContent="Export or load a VYNDI geometry snapshot to compare and ghost-overlay revisions.";return;}
    const current=snapshot();
    const diff=geometryRevisionDiff(comparisonSnapshot.revision,current.revision,comparisonSnapshot.preview.dimensions||{},current.preview.dimensions||{});
    const vectors=overlayVectors(comparisonSnapshot.preview.nodes,current.preview.nodes);
    const moved=vectors.filter(x=>x.status==="OK"&&x.magnitudeMm>.01).sort((a,b)=>b.magnitudeMm-a.magnitudeMm);
    $("suiteRevisionSummary").innerHTML=`<b>${diff.fromRevision} → ${diff.toRevision}</b> · ${diff.changes.length} dimension changes · ${moved.length} moved datums<br>${moved.slice(0,5).map(x=>x.id+": "+x.magnitudeMm.toFixed(2)+" mm").join(" · ")||"No moved datum"}`;
  }

  function readiness(){
    const state=getState(),m=manufacturingGate(manufacturing),q=qcDisposition(qc),v=validationGate(validation),t=traceClosure(trace,{requireVerifiedMappings:true}),layup=layupInstructionState();
    const materialPass=materialQualificationState().usedQualified;
    const architectureVerified=plyArchitectureState().verified;
    const laminatePass=(laminateAnalysis?.status==="PASS"||state.laminate?.status==="SOLVED")&&architectureVerified;
    const feaPass=Boolean(feaResult)||state.fea?.status==="SOLVED";
    return releaseReadiness({
      cad:cadReleaseStatus(state.cad),
      clearance:interference?.status==="PASS"&&toe?.status==="CLEAR"?"PASS":interference?.status,
      material:materialPass?"PASS":"BLOCKED",
      fea:feaPass?"PASS":"BLOCKED",
      laminate:laminatePass?"PASS":"BLOCKED",
      manufacturing:m.status==="PASS"&&layup.status==="COMPLETE"?"PASS":"BLOCKED",qc:q.status,validation:v.status,traceability:t.status
    });
  }

  function closureState(){
    const m=manufacturingGate(manufacturing),q=qcDisposition(qc),v=validationGate(validation),t=traceClosure(trace,{requireVerifiedMappings:true}),layup=layupInstructionState();
    const mass=massState(),br=bomRollup(bom),rr=readiness();
    return assessWorkstreamClosure({
      assemblyReady:Boolean(assembly?.components?.length),
      interferenceStatus:interference?.status,
      toeStatus:toe?.status,
      plyRows:plyBook.plies?.length||0,
      traceStatus:t.status,
      feaEvidence:Boolean(feaResult),
      cfdEvidence:Boolean(cfdResult),
      manufacturingStatus:m.status==="PASS"&&layup.status==="COMPLETE"?"PASS":"OPEN",
      qcStatus:q.status,
      validationStatus:v.status,
      massComplete:mass.result.status!=="PARTIAL"&&mass.roll.totalG>0,
      bomComplete:br.status==="COMPLETE",
      revisionCompared:Boolean(comparisonSnapshot),
      vyndiReceipt:Boolean(vyndiReceipt?.receiptId),
      releaseStatus:rr.status
    });
  }

  function renderClosure(){
    if(!$("suiteClosureMatrix"))return;
    const closure=closureState();
    $("suiteClosureMatrix").innerHTML=
      `<div class="suite-box"><b class="${statusClass(closure.softwareReady?"PASS":"BLOCKED")}">SOFTWARE ${closure.softwareReady?"CLOSED":"OPEN"}</b> · engineering evidence ${closure.evidenceClosed?"CLOSED":"OPEN"}<br>Open evidence: ${closure.openEvidence.join(" · ")||"none"}</div>`+
      closure.rows.map(x=>`<div class="suite-row"><span>${x.id}</span><span>${x.label}</span><span class="${statusClass(x.software)}">${x.software}</span><span class="${statusClass(x.evidence)}">${x.evidence}</span><span></span></div>`).join("");
  }

  function renderReadiness(){
    if(!$("suiteReadiness"))return;
    const r=readiness();
    $("suiteReadiness").innerHTML=`<b class="${statusClass(r.status)}">${r.status}</b><br><span class="suite-mini">Blocked: ${r.blocked.join(" · ")||"none"}<br>Human release approval remains mandatory.</span>`;
  }

  function render(){
    renderAssembly();renderPly();renderMaterialQualification();renderEvidenceRegistry();renderTrace();renderMfg();renderBom();renderRevision();renderReadiness();renderClosure();
    persistWorkspace();
  }

  function wire(){
    if($("suiteMaterialOptions"))$("suiteMaterialOptions").innerHTML=Object.entries(materialCards).map(([id,card])=>`<option value="${id}">${card.label||id}</option>`).join("");
    ["suiteBbWidth","suiteSeatpostDia","suiteRimInternal","suiteRimDepth","suiteFrontRotor","suiteRearRotor","suiteFrontAxle","suiteRearAxle","suiteStemLength","suitePortDia","suiteMinGap","suiteShoeLength","suiteCleatHeel","suiteShoeWidth"].forEach(id=>$(id)?.addEventListener("input",refreshGeometry));
    const redrawAssembly=()=>viewer.updateAssembly(assembly,{
      visible:$("suiteAssemblyVisible")?.checked!==false,
      showServiceEnvelopes:$("suiteServiceVisible")?.checked===true
    });
    $("suiteAssemblyVisible")?.addEventListener("change",redrawAssembly);
    $("suiteServiceVisible")?.addEventListener("change",redrawAssembly);
    $("suiteToeVisible")?.addEventListener("change",()=>viewer.updateToeOverlap(toe,{visible:$("suiteToeVisible")?.checked===true}));

    $("suiteAddPly")?.addEventListener("click",()=>{
      try{
        const p={
          id:text("suitePlyId"),patchId:text("suitePatchId"),materialId:text("suiteMaterialId"),
          orientationDeg:num("suitePlyOrientation"),thicknessMm:num("suitePlyThickness"),quantity:num("suitePlyQty",1),
          side:text("suitePlySide","BOTH"),layupOrder:text("suitePlyOrder").trim()===""?null:num("suitePlyOrder"),clockingDeg:num("suitePlyClocking"),overlapMm:num("suitePlyOverlap"),
          termination:text("suitePlyTermination","STAGGERED"),surface:text("suitePlySurface","OML"),
          plyCutId:text("suitePlyCutId"),toolSide:text("suiteToolSide"),layupDatum:text("suiteLayupDatum"),
          startStationMm:text("suiteStartStation").trim()===""?null:num("suiteStartStation"),
          endStationMm:text("suiteEndStation").trim()===""?null:num("suiteEndStation"),
          dropDistanceMm:text("suiteDropDistance").trim()===""?null:num("suiteDropDistance"),
          staggerPositionMm:text("suiteStaggerPosition").trim()===""?null:num("suiteStaggerPosition"),
          featherLengthMm:text("suiteFeatherLength").trim()===""?null:num("suiteFeatherLength"),
          debulkAfter:Boolean($("suiteDebulkAfter")?.checked)
        };
        if(!plyBook.plies.length)plyBook=createPlyBook({configurationId:getConfigurationId(),revision:getRevision(),plies:[]});
        validateSourcePlyBook({configurationId:getConfigurationId(),revision:getRevision(),allowDistinctRevision:true,plyBook:{...plyBook,plies:[...plyBook.plies.filter(x=>x.id!==p.id),p]}});
        plyBook=plyBook.plies.some(x=>x.id===p.id)?updatePly(plyBook,p.id,p):addPly(plyBook,p);
        patchAreas[p.patchId]=num("suitePatchArea");
        materialDensity[p.materialId]=num("suiteMaterialDensity");
        if(!trace.nodes.some(x=>x.id==="PLY:"+p.id))buildTraceForPly(p);
        laminateAnalysis=null;render();
      }catch(e){$("suitePlySummary").textContent="Ply blocked: "+e.message;}
    });
    $("suiteExportPly")?.addEventListener("click",()=>download("VYNDI_ply_book.csv",plyBookToCsv(plyBook),"text/csv"));
    $("suiteExportPlyJson")?.addEventListener("click",()=>download("VYNDI_ply_book.json",JSON.stringify({plyBook,patchAreas,materialDensity},null,2)));
    $("suitePlyFile")?.addEventListener("change",async e=>{
      const f=e.target.files?.[0];if(!f)return;
      try{
        const payload=JSON.parse(await f.text()),book=payload.plyBook||payload;
        if(book.schema!=="VYNDI_PLY_BOOK_V1"||!Array.isArray(book.plies))throw new Error("unsupported Ply Book JSON");
        validateSourcePlyBook({configurationId:getConfigurationId(),revision:getRevision(),allowDistinctRevision:true,plyBook:book});
        plyBook=createPlyBook({configurationId:book.configurationId,revision:book.revision,plies:book.plies});
        Object.assign(patchAreas,payload.patchAreas||{});
        Object.assign(materialDensity,payload.materialDensity||{});
        trace=createTraceGraph();
        for(const p of plyBook.plies)buildTraceForPly(p);
        laminateAnalysis=null;render();
      }catch(err){$("suitePlySummary").textContent="Ply import blocked: "+err.message;}
    });
    $("suiteMappingTemplate")?.addEventListener("click",()=>{
      const cad=getCadMeta?.();
      if(!cad?.geometryFingerprint){$("suiteTraceSummary").textContent="Mapping template blocked: load the controlled STEP first.";return;}
      const firstPatch=plyArchitectureState().architecture.patches[0]?.patchId||"REPLACE_PATCH_ID";
      const payload={
        schema:"VYNDI_PATCH_MAPPING_V1",
        configurationId:getConfigurationId(),
        geometryFingerprint:geometryFingerprint(),
        cadGeometryFingerprint:cad.geometryFingerprint,
        meshFingerprint:"REPLACE_WITH_SOLVER_MESH_FINGERPRINT",
        evidenceRef:"REPLACE_WITH_CONTROLLED_MAPPING_EVIDENCE",
        stepTopology:viewer.getReferenceTopology?.()||[],
        mappings:[{
          patchId:firstPatch,
          cadFaceSet:"REPLACE_WITH_CAD_FACESET_ID",
          feaSet:"REPLACE_WITH_FEA_SET_ID",
          stepTargets:[{meshIndex:0,brepFaceIndices:[0],triangleIndices:[]}],
          feaElementTargets:[{elementId:"REPLACE_ELEMENT_ID",meshIndex:0,triangleIndices:[0]}],
          note:"Replace example indices with verified mapping evidence; do not submit placeholders."
        }]
      };
      download("VYNDI_patch_mapping_template.json",JSON.stringify(payload,null,2));
    });

    $("suiteTraceMappingFile")?.addEventListener("change",async e=>{
      const f=e.target.files?.[0];if(!f)return;
      try{
        const normalized=normalizeVerifiedPatchMapping(JSON.parse(await f.text()),{configurationId:getConfigurationId(),geometryFingerprint:geometryFingerprint(),cadGeometryFingerprint:getCadMeta()?.geometryFingerprint||null});
        for(const row of normalized.mappings){
          const patchId=row.patchId,cadId="CAD:"+patchId,feaId="FEA:"+patchId;
          if(!trace.nodes.some(n=>n.id===cadId)||!trace.nodes.some(n=>n.id===feaId))throw new Error("mapping references unknown patch "+patchId);
          trace=setTraceNodeVerification(trace,cadId,{verification:"VERIFIED",source:row.cadFaceSet,evidence:normalized.evidenceRef});
          trace=setTraceNodeVerification(trace,feaId,{verification:"VERIFIED",source:row.feaSet,evidence:normalized.evidenceRef+" · mesh "+normalized.meshFingerprint});
          trace=setTraceLinkVerification(trace,{from:patchId,to:cadId,relation:"APPLIES_TO",verification:"VERIFIED",evidence:normalized.evidenceRef});
          trace=setTraceLinkVerification(trace,{from:cadId,to:feaId,relation:"MESHED_AS",verification:"VERIFIED",evidence:normalized.evidenceRef});
        }
        verifiedMappings=normalized;
        evidenceRegistry=upsertEvidence(evidenceRegistry,{id:"TRACE:"+normalized.evidenceRef,domain:"TRACEABILITY",type:"PATCH_MAPPING",ref:normalized.evidenceRef,status:"VERIFIED",
          metadata:{geometryFingerprint:normalized.geometryFingerprint,cadGeometryFingerprint:normalized.cadGeometryFingerprint,meshFingerprint:normalized.meshFingerprint,patches:normalized.mappings.map(x=>x.patchId)}});
        render();
      }catch(err){verifiedMappings=null;onHighlightMapping(null,"CLEAR");$("suiteTraceSummary").textContent="Trace mapping blocked: "+err.message;}
      finally{e.target.value="";}
    });
    $("suiteMaterialFile")?.addEventListener("change",async e=>{
      const f=e.target.files?.[0];if(!f)return;
      try{
        const payload=JSON.parse(await f.text());
        const normalizedPayload=payload?.schema==="VYNDI_TORAY_MATERIAL_SOURCE_V1"
          ?createTorayMaterialImportBundle(payload.materialId,payload.record||{})
          :payload;
        const cards=normalizedPayload.cards||normalizedPayload.materials||normalizedPayload;
        if(!cards||typeof cards!=="object"||Array.isArray(cards))throw new Error("material JSON must contain a cards object");
        materialCards={...materialCards,...cards};laminateAnalysis=null;render();
        $("suiteMaterialOptions").innerHTML=Object.entries(materialCards).map(([id,card])=>`<option value="${id}">${card.label||id}</option>`).join("");
        $("suiteLaminateAnalysis").textContent=`Loaded ${Object.keys(cards).length} supplier material card(s). No values were silently substituted.`;
      }catch(err){$("suiteLaminateAnalysis").textContent="Material load blocked: "+err.message;}
    });
    ["suiteCltPatch","suiteCltSide","criterion","suiteNx","suiteNy","suiteNxy","suiteMx","suiteMy","suiteMxy"].forEach(id=>$(id)?.addEventListener(["suiteCltPatch","suiteCltSide","criterion"].includes(id)?"change":"input",()=>{laminateAnalysis=null;render();}));
    $("suiteAnalyseLaminate")?.addEventListener("click",()=>{
      try{
        if(!plyBook.plies.length)throw new Error("add at least one controlled ply");
        const arch=plyArchitectureState().architecture;
        const patchId=text("suiteCltPatch"),side=text("suiteCltSide","LEFT");
        const patch=arch.patches.find(p=>p.patchId===patchId);
        if(!patch)throw new Error("select a controlled CLT patch");
        const stack=patch.stacks?.[side];
        if(!stack?.layers?.length)throw new Error(`no plies apply to ${patchId} ${side}`);
        if(stack.orderStatus!=="VERIFIED_OML_TO_IML")throw new Error(`${patchId} ${side} layup order is ${stack.orderStatus}: ${stack.orderReason}`);
        const plies=stack.layers.map(layer=>{
          const material=materialCards[layer.materialId];
          if(!material)throw new Error("material card not found: "+layer.materialId);
          return {thickness:Number(layer.thicknessMm),angle:Number(layer.orientationDeg),material,sourcePlyId:layer.sourcePlyId,layupOrder:layer.layupOrder};
        });
        const loads={N:[num("suiteNx"),num("suiteNy"),num("suiteNxy")],M:[num("suiteMx"),num("suiteMy"),num("suiteMxy")]};
        laminateAnalysis={...analyseLaminate({plies,loads,criterion:text("criterion","tsai-wu")}),patchId,side,orderStatus:stack.orderStatus,loads};
        render();
      }catch(err){laminateAnalysis=null;render();$("suiteLaminateAnalysis").textContent="Laminate solve blocked: "+err.message;}
    });

    $("suiteExportLayupCsv")?.addEventListener("click",()=>{
      const plan=layupInstructionState();download("VYNDI_layup_instructions.csv",layupInstructionsToCsv(plan),"text/csv");
    });
    $("suiteExportLayupJson")?.addEventListener("click",()=>{
      const plan=layupInstructionState();download("VYNDI_layup_instructions.json",JSON.stringify(plan,null,2));
    });
    if($("suiteMfgStage"))$("suiteMfgStage").innerHTML=MANUFACTURING_STAGES.map(x=>`<option>${x}</option>`).join("");
    $("suiteSetMfg")?.addEventListener("click",()=>{
      try{
        const evidence=text("suiteMfgEvidence").trim();
        manufacturing=updateManufacturingStage(manufacturing,text("suiteMfgStage"),{
          status:text("suiteMfgStatus"),evidence:evidence?[evidence]:[]
        });
        if(evidence&&!evidenceRegistry.items.some(x=>x.id==="MFG:"+text("suiteMfgStage"))){
          evidenceRegistry=addEvidence(evidenceRegistry,{id:"MFG:"+text("suiteMfgStage"),domain:"MANUFACTURING",ref:evidence,status:"ATTACHED"});
        }
        render();
      }catch(e){$("suiteMfgSummary").textContent="Manufacturing update blocked: "+e.message;}
    });

    if($("suiteNdtMethod"))$("suiteNdtMethod").innerHTML=NDT_METHODS.map(x=>`<option>${x}</option>`).join("");
    $("suiteAddInspection")?.addEventListener("click",()=>{
      try{
        const evidence=text("suiteInspectionEvidence").trim();
        const row=createInspection({
          id:text("suiteInspectionId"),zone:text("suiteInspectionZone"),method:text("suiteNdtMethod"),
          criterion:text("suiteInspectionCriterion"),result:text("suiteInspectionResult"),
          evidence:evidence?[evidence]:[]
        });
        qc={...qc,items:[...qc.items,row]};
        if(evidence&&!evidenceRegistry.items.some(x=>x.id==="QC:"+row.id)){
          evidenceRegistry=addEvidence(evidenceRegistry,{id:"QC:"+row.id,domain:"QC_NDT",ref:evidence,status:"ATTACHED"});
        }
        render();
      }catch(e){$("suiteMfgSummary").textContent="Inspection blocked: "+e.message;}
    });

    if($("suiteValidationCase"))$("suiteValidationCase").innerHTML=VALIDATION_CASES.map(x=>`<option>${x}</option>`).join("");
    $("suiteSetValidation")?.addEventListener("click",()=>{
      try{
        const evidence=text("suiteValidationEvidence").trim();
        const id=text("suiteValidationCase");
        validation=updateValidationCase(validation,id,{status:text("suiteValidationStatus"),evidence:evidence?[evidence]:[]});
        if(evidence&&!evidenceRegistry.items.some(x=>x.id==="VAL:"+id)){
          evidenceRegistry=addEvidence(evidenceRegistry,{id:"VAL:"+id,domain:"VALIDATION",ref:evidence,status:"ATTACHED"});
        }
        render();
      }catch(e){$("suiteMfgSummary").textContent="Validation update blocked: "+e.message;}
    });

    ["suiteWastePct","suiteInsertMass","suitePaintMass","suiteAdhesiveMass","suiteHardwareMass"].forEach(id=>$(id)?.addEventListener("input",render));
    $("suiteBomSet")?.addEventListener("click",()=>{bom=upsertBomItem(bom,{id:text("suiteBomId"),description:text("suiteBomId"),qty:num("suiteBomQty",1),massG:num("suiteBomMass"),status:"USER_ENTERED"});render();});

    $("suiteExportSnapshot")?.addEventListener("click",()=>download(`VYNDI_${getRevision().replaceAll(" ","_")}_geometry_snapshot.json`,JSON.stringify(snapshot(),null,2)));
    $("suiteRevisionFile")?.addEventListener("change",async e=>{
      const f=e.target.files?.[0];if(!f)return;
      try{comparisonSnapshot=JSON.parse(await f.text());if(comparisonSnapshot.schema!=="VYNDI_GEOMETRY_SNAPSHOT_V1")throw new Error("unsupported snapshot schema");viewer.updateRevisionGhost(comparisonSnapshot.preview,{visible:true});render();}
      catch(err){$("suiteRevisionSummary").textContent="Revision load blocked: "+err.message;}
    });
    $("suiteClearRevision")?.addEventListener("click",()=>{comparisonSnapshot=null;viewer.clearRevisionGhost();render();});

    $("suiteSimHealth")?.addEventListener("click",async()=>{
      try{const b=new SimcenterBridge({baseUrl:text("suiteSimUrl","http://127.0.0.1:8794"),token:text("suiteSimToken")});$("suiteSimOut").textContent=JSON.stringify(await b.health(),null,2);}
      catch(e){$("suiteSimOut").textContent="Bridge unavailable/gated: "+e.message;}
    });
    $("suiteSimPrepare")?.addEventListener("click",async()=>{
      try{
        const bridge=new SimcenterBridge({baseUrl:text("suiteSimUrl","http://127.0.0.1:8794"),token:text("suiteSimToken")});
        const caseDef=buildSimcenterStructuralCase({configurationId:getConfigurationId(),geometryFingerprint:geometryFingerprint(),meshRef:"CONTROLLED_MESH_REQUIRED",materialRef:"QUALIFIED_MATERIAL_CARD_REQUIRED",loadCases:["ISO4210_FRAME_FATIGUE_PEDALLING","ISO4210_FRAME_IMPACT"]});
        const prepared=await bridge.prepare(caseDef);
        simCaseId=prepared.caseId||prepared.id||null;
        $("suiteSimOut").textContent=JSON.stringify({prepared,simCaseId},null,2);
      }catch(e){$("suiteSimOut").textContent="Prepare blocked: "+e.message;}
    });
    $("suiteSimRun")?.addEventListener("click",async()=>{
      try{
        if(!simCaseId)throw new Error("prepare a case first");
        const bridge=new SimcenterBridge({baseUrl:text("suiteSimUrl","http://127.0.0.1:8794"),token:text("suiteSimToken")});
        $("suiteSimOut").textContent=JSON.stringify(await bridge.run(simCaseId),null,2);
      }catch(e){$("suiteSimOut").textContent="Run blocked: "+e.message;}
    });
    async function acceptFeaEnvelope(envelope,label){
      const caseDef=buildSimcenterStructuralCase({
        configurationId:getConfigurationId(),geometryFingerprint:geometryFingerprint(),
        meshRef:"CONTROLLED_MESH_REQUIRED",materialRef:"QUALIFIED_MATERIAL_CARD_REQUIRED",
        loadCases:["ISO4210_FRAME_FATIGUE_PEDALLING","ISO4210_FRAME_IMPACT"]
      });
      const check=validateSimcenterResult(envelope,caseDef);
      if(!check.ok)throw new Error(check.errors.join("; "));
      feaResult=check.result;
      onValidatedFeaResult(check.result,label);
      $("suiteSimOut").textContent=JSON.stringify({status:check.status,label,result:check.result},null,2);
      render();
    }
    $("suiteSimFetch")?.addEventListener("click",async()=>{
      try{
        if(!simCaseId)throw new Error("prepare a case first");
        const bridge=new SimcenterBridge({baseUrl:text("suiteSimUrl","http://127.0.0.1:8794"),token:text("suiteSimToken")});
        await acceptFeaEnvelope(await bridge.result(simCaseId),"Simcenter bridge "+simCaseId);
      }catch(e){$("suiteSimOut").textContent="FEA fetch blocked: "+e.message;}
    });
    $("suiteFeaFile")?.addEventListener("change",async e=>{
      const f=e.target.files?.[0];if(!f)return;
      try{await acceptFeaEnvelope(JSON.parse(await f.text()),f.name);}
      catch(err){$("suiteSimOut").textContent="FEA result blocked: "+err.message;}
    });
    $("suiteExportFeaCase")?.addEventListener("click",()=>{
      const c=buildSimcenterStructuralCase({configurationId:getConfigurationId(),geometryFingerprint:geometryFingerprint(),meshRef:"CONTROLLED_MESH_REQUIRED",materialRef:"QUALIFIED_MATERIAL_CARD_REQUIRED",loadCases:["ISO4210_FRAME_FATIGUE_PEDALLING","ISO4210_FRAME_IMPACT"]});
      download("VYNDI_simcenter_structural_case.json",JSON.stringify(c,null,2));
    });
    $("suiteExportCfdCase")?.addEventListener("click",()=>{
      const c=buildCfdCase({configurationId:getConfigurationId(),geometryFingerprint:geometryFingerprint(),referenceAreaM2:null});
      download("VYNDI_cfd_case.json",JSON.stringify(c,null,2));
    });
    $("suiteCfdFile")?.addEventListener("change",async e=>{
      const f=e.target.files?.[0];if(!f)return;
      try{
        const result=JSON.parse(await f.text()),caseDef=buildCfdCase({configurationId:getConfigurationId(),geometryFingerprint:geometryFingerprint(),referenceAreaM2:result.referenceAreaM2??null});
        const check=validateCfdResult(result,caseDef);if(!check.ok)throw new Error(check.errors.join("; "));
        cfdResult=result;$("suiteCfdOut").textContent="CFD result accepted for development · "+result.rows.length+" rows";
      }catch(err){$("suiteCfdOut").textContent="CFD result blocked: "+err.message;}
    });

    if($("suiteEvidenceDomain"))$("suiteEvidenceDomain").innerHTML=EVIDENCE_DOMAINS.map(x=>`<option>${x}</option>`).join("");
    $("suiteAddEvidence")?.addEventListener("click",()=>{
      try{
        evidenceRegistry=addEvidence(evidenceRegistry,{
          id:text("suiteEvidenceId"),domain:text("suiteEvidenceDomain"),
          ref:text("suiteEvidenceRef"),status:text("suiteEvidenceStatus"),type:"CONTROLLED_REFERENCE"
        });
        render();
      }catch(e){$("suiteEvidenceRegistry").textContent="Evidence attach blocked: "+e.message;}
    });
    $("suiteExportWorkspace")?.addEventListener("click",()=>download("VYNDI_engineering_workspace.json",JSON.stringify(exportWorkspaceState(workspaceState()),null,2)));
    $("suiteWorkspaceFile")?.addEventListener("change",async e=>{
      const f=e.target.files?.[0];if(!f)return;
      try{applyWorkspaceState(JSON.parse(await f.text()));refreshGeometry();}
      catch(err){$("suiteEvidenceOut").textContent="Workspace import blocked: "+err.message;}
    });

    $("suiteExportEvidence")?.addEventListener("click",()=>{
      const mass=massState(),packet=buildEvidencePacket({
        configurationId:getConfigurationId(),revision:getRevision(),geometry:snapshot(),
        assembly,clearance:{interference,toe},laminate:{plyBook,summary:summarizePlyBook(plyBook),analysis:laminateAnalysis,layupInstructions:layupInstructionState()},
        manufacturing,qc,validation,cfd:cfdResult,traceability:{graph:trace,verifiedMappings},bom,mass,readiness:readiness()
      });
      download("VYNDI_engineering_evidence.json",JSON.stringify(packet,null,2));
    });
    $("suitePushEvidence")?.addEventListener("click",async()=>{
      try{
        const mass=massState(),packet=buildEvidencePacket({configurationId:getConfigurationId(),revision:getRevision(),geometry:snapshot(),assembly,clearance:{interference,toe},laminate:{plyBook,summary:summarizePlyBook(plyBook),analysis:laminateAnalysis,layupInstructions:layupInstructionState()},manufacturing,qc,validation,cfd:cfdResult,traceability:{graph:trace,verifiedMappings},bom,mass,readiness:readiness()});
        const client=new VyndiOsEvidenceClient({baseUrl:text("suiteVyndiUrl"),token:text("suiteVyndiToken")});
        const receipt=await client.push(packet);
        if(!receipt?.receiptId||receipt.fingerprint!==packet.fingerprint)throw new Error("VYNDI OS receipt verification failed");
        vyndiReceipt=receipt;
        $("suiteEvidenceOut").textContent=JSON.stringify(receipt,null,2);
        render();
      }catch(e){$("suiteEvidenceOut").textContent="Evidence push gated: "+e.message;}
    });
  }

  restoreWorkspace();
  wire();refreshGeometry();
  return {refreshGeometry,render,recordAnalysisEvidence,invalidateTraceMappings,getState:()=>({
    assembly,interference,toe,plyBook,laminateAnalysis,trace,verifiedMappings,manufacturing,qc,validation,bom,
    cfdResult,feaResult,evidenceRegistry,vyndiReceipt,layupInstructions:layupInstructionState(),patchAreas:{...patchAreas},materialDensity:{...materialDensity},materialCards:{...materialCards},readiness:readiness(),closure:closureState(),lastGeometryFingerprint
  })};
}
