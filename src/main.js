import "./style.css";
import baseline from "../config/ek75-baseline.json";
import governance from "../config/workbench-governance.json";
import materials from "../config/materials.json";
import cadAuthorityManifest from "../config/cad-authority.json";
import cadDevelopmentReferences from "../config/cad-development-references.json";
import {assessCadAuthority} from "./engines/cad-authority.js";
import {createState,invalidateFrom,markSolved} from "./engines/state.js";
import {derivedGeometry,k75SectionAt} from "./engines/geometry.js";
import {
  buildTubeProfile,uniformWallEstimate,compareProfiles,
  profileToCsv,profileToDxf,profileToSvg,profileToJson,
  TUBE_PROFILE_PRESETS
} from "./engines/tube-profile.js";
import {buildK75Loft,loftToObj,loftToStl,loftToJson} from "./engines/tube-loft.js";
import {buildVaeaFrameSurfaces} from "./engines/frame-surfaces.js";
import {
  FRAME_MEMBER_LIBRARY,canonicalMemberId,memberLabel,
  memberSectionSpec,createMemberDrafts,profileMatchesSpec,updateMemberDraft
} from "./engines/member-profiles.js";
import {computePreviewGeometry,EDITABLE_DATUMS} from "./engines/preview-geometry.js";
import {StepViewer} from "./viewer/step-viewer.js";
import {VayuBridge} from "./integrations/bridge-client.js";
import {initEngineeringSuite} from "./engineering-suite.js";
import {initAnalysisStudio} from "./analysis-studio.js";
import {initPlyArchitectureStudio} from "./ply-architecture-studio.js";

const $=id=>document.getElementById(id);
const state=createState();
let size="M";
let authorityRevision="5.3.9 E-K75";
let resultPayload=null;
const resultRegistry=new Map();
let stepLoaded=false;
let compareA=null;
let compareB=null;
let latestLoft=null;
let latestFrameSurfaceModel=null;
let latestPreview=null;
let activeFrameMember="DOWN_TUBE";
let memberDrafts=createMemberDrafts(baseline);
let selectedDatum="bb";
let datumOverrides={};
let loftError=null;
let stepReferenceMeta=null;
let engineeringSuite=null;
let analysisStudio=null;
let plyArchitectureStudio=null;
const DEFAULT_STEP_ASSET=(import.meta.env.BASE_URL||"/")+"cad/VELOXIS_R539_EK75_M_R4_POLISHED_VISUAL_FRAMESET.step";

const viewer=new StepViewer($("viewport"),{
  onSelect:sel=>{
    $("selection").textContent=`NAME: ${sel.name}\nSOURCE: ${sel.kind}\nMESH INDEX: ${sel.meshIndex??"n/a"}\nTRIANGLE INDEX: ${sel.triangleIndex??"n/a"}\nB-REP FACE INDEX: ${sel.brepFaceIndex??"n/a"}\n\nUse these indices only with the exact loaded STEP SHA-256.`;
    if(sel.kind==="VAEA_FRAME_SURFACE")syncMemberSelection(sel.memberGroup||sel.name);
    if(sel.kind==="DATUM_POINT"&&sel.datumKey){
      selectedDatum=sel.datumKey;
      $("datumSelect").value=selectedDatum;
      syncDatumInputs();
      renderDatumStudio();
      focusPanel("datumStudio");
    }
  }
});

function currentSize(){return baseline.sizes[size];}
function syncQuickChoices(){
  document.querySelectorAll("[data-quick-size]").forEach(btn=>btn.classList.toggle("active",btn.dataset.quickSize===size));
  const tyre=Number($("tyreW")?.value||35);
  document.querySelectorAll("[data-quick-tyre]").forEach(btn=>btn.classList.toggle("active",Number(btn.dataset.quickTyre)===tyre));
}
function approx(a,b,tol=.001){return Math.abs(Number(a)-Number(b))<=tol;}
function pct(v){return v==null?"n/a":`${v>=0?"+":""}${v.toFixed(1)}%`;}
function sci(v){return Number(v).toExponential(3);}
function familyLabel(f){
  return f==="KAMM_NACA"?"Kamm-tail / NACA":f==="ELLIPSE"?"Ellipse":"Superellipse";
}

function resultFieldKey(field){
  const raw=String(field||"").toLowerCase().replaceAll("-","_");
  if(raw.includes("sigma1")||raw.includes("σ1"))return "sigma1";
  if(raw.includes("sigma2")||raw.includes("σ2"))return "sigma2";
  if(raw.includes("tau12")||raw.includes("τ12")||raw.includes("shear"))return "tau12";
  if(raw.includes("tsai")||raw.includes("failure")||raw.includes("_fi"))return "failure";
  if(raw.includes("disp"))return "displacement";
  if(raw.includes("stiff"))return "stiffness";
  if(raw.includes("von_mises")||raw.includes("mises"))return "von_mises";
  return raw||"scalar";
}

function validateResultLineage(payload){
  if(!payload||typeof payload!=="object")throw new Error("result JSON must be an object");
  if(!payload.field)throw new Error("result field is required");
  const source=payload.source;
  if(!source||typeof source!=="object")throw new Error("result source lineage is required");
  const required=["configuration","geometry_fingerprint","mesh_fingerprint","load_case"];
  const key=resultFieldKey(payload.field);
  if(["sigma1","sigma2","tau12","failure","stiffness","von_mises"].includes(key))required.push("material_revision");
  const missing=required.filter(k=>!String(source[k]??"").trim());
  if(missing.length)throw new Error("result lineage missing: "+missing.join(", "));
  if(source.configuration!==baseline.configuration_id)throw new Error(`configuration mismatch: result ${source.configuration} vs workbench ${baseline.configuration_id}`);
  if(state.cad.status!=="SOLVED"||!stepReferenceMeta?.geometryFingerprint)throw new Error("matching CAD must be loaded before a result field");
  if(source.size!==size||source.cad_file!==stepReferenceMeta.fileName||source.geometry_fingerprint!==stepReferenceMeta.geometryFingerprint)
    throw new Error("result size, STEP filename or SHA-256 does not match current CAD");
  if(!Array.isArray(payload.meshes)||!payload.meshes.length)throw new Error("result meshes array is required");
  return {key,source};
}

function setResultLegend(result,payload,fileName=""){
  const legend=$("resultLegend");
  if(!legend)return;
  const min=Number(result.min),max=Number(result.max),range=max-min;
  const value=t=>Number.isFinite(min)&&Number.isFinite(max)?(min+range*t):null;
  legend.hidden=false;
  $("resultLegendTitle").textContent=String(payload.field||"SCALAR FIELD").replaceAll("_"," ").toUpperCase();
  $("resultLegendLoadCase").textContent=payload.source?.load_case||"Load case —";
  $("resultLegendMax").textContent=Number.isFinite(max)?max.toPrecision(5):"—";
  $("resultLegendQ3").textContent=value(.75)?.toPrecision(4)??"—";
  $("resultLegendMid").textContent=value(.5)?.toPrecision(4)??"—";
  $("resultLegendQ1").textContent=value(.25)?.toPrecision(4)??"—";
  $("resultLegendMin").textContent=Number.isFinite(min)?min.toPrecision(5):"—";
  $("resultLegendSource").textContent=fileName||"Validated solver result";
  if($("viewportModeLabel"))$("viewportModeLabel").textContent="FEA / scalar result";
}

function clearResultLegend(){
  if($("resultLegend"))$("resultLegend").hidden=true;
  if($("viewportModeLabel"))$("viewportModeLabel").textContent="Engineering geometry";
}

function markResultStages(payload,evidence){
  const key=resultFieldKey(payload.field);
  markSolved(state,"fea",evidence);
  if(["sigma1","sigma2","tau12","failure"].includes(key))markSolved(state,"plyStress",evidence);
  if(key==="failure")markSolved(state,"failure",evidence);
}

function applyResultPayload(payload,fileName,{store=true}={}){
  const lineage=validateResultLineage(payload);
  viewer.resetMaterial();
  const result=viewer.applyScalarField(payload);
  if(result.applied!==payload.meshes.length)throw new Error("one or more scalar fields did not match the STEP mesh vertices");
  viewer.setResultMode(true);
  viewer.setView("SIDE");
  resultPayload=payload;
  const evidence={file:fileName||"loaded result",field:result.field,min:result.min,max:result.max,source:payload.source};
  markResultStages(payload,evidence);
  if(store)resultRegistry.set(lineage.key,{payload,fileName,result});
  setResultLegend(result,payload,fileName);
  return {result,key:lineage.key};
}

function seedControls(){
  $("authorityRevision").value=authorityRevision;
  $("size").innerHTML=Object.keys(baseline.sizes).map(s=>`<option>${s}</option>`).join("");
  $("profilePreset").innerHTML='<option value="">Custom / current</option>'+Object.entries(TUBE_PROFILE_PRESETS).map(([id,p])=>`<option value="${id}">${p.label}</option>`).join("");
  $("datumSelect").innerHTML=EDITABLE_DATUMS.map(d=>`<option value="${d.id}">${d.label}</option>`).join("");
  $("datumSelect").value=selectedDatum;
  $("size").value=size;
  loadSize(size);
}

function loadSize(s){
  size=s;
  const g=currentSize();
  $("size").value=s;
  $("tyreW").value=35;
  $("tyreH").value=35;
  $("wheelbase").value=g.wheelbase_reference;
  $("chainstay").value=g.cs;
  $("seatstay").value=500;
  $("seatTubeLength").value=g.seat_tube;
  $("bbDrop").value=g.bb_drop;
  $("crank").value=g.crank;
  $("offset").value=g.fork_offset;
  $("headAngle").value=g.ha;
  $("junctionX").value=0;
  $("junctionY").value=0;
  $("junctionZ").value=0;
  $("seatstayDrop").value=0;
  datumOverrides={};
  selectedDatum="bb";
  $("datumSelect").value=selectedDatum;
  syncDatumInputs();
  memberDrafts=createMemberDrafts(baseline,+$("station").value||.35);
  $("profilePreset").value="";
  loadMemberIntoEditor(activeFrameMember);
  updateFamilyVisibility();
  syncQuickChoices();
  geometryChanged("size/baseline reset",{captureMember:false});
}

function inputs(){
  return {
    tyre:{bsd:622,inflatedHeight:+$("tyreH").value,inflatedWidth:+$("tyreW").value},
    wheelbase:+$("wheelbase").value,
    chainstay:+$("chainstay").value,
    seatstay:+$("seatstay").value,
    seatTubeLength:+$("seatTubeLength").value,
    bbDrop:+$("bbDrop").value,
    crankLength:+$("crank").value,
    pedalThickness:0,
    forkOffset:+$("offset").value,
    headAngleDeg:+$("headAngle").value,
    junctionDeltaX:+$("junctionX").value,
    junctionDeltaY:+$("junctionY").value,
    junctionDeltaZ:+$("junctionZ").value,
    station:+$("station").value,
    seatstayDropMm:+$("seatstayDrop").value,
    datumOverrides:JSON.parse(JSON.stringify(datumOverrides)),
    profile:{
      family:$("profileFamily").value,
      chord:+$("kammChord").value,
      thickness:+$("kammThickness").value,
      lambda:+$("kammLambda").value,
      exponent:+$("superExp").value,
      rotationDeg:+$("profileRotation").value,
      wallThicknessMm:+$("wallThickness").value,
      densityGcm3:+$("profileDensity").value
    }
  };
}

function editorProfileConfig(){
  const i=inputs();
  return {
    family:i.profile.family,
    chord:i.profile.chord,
    thickness:i.profile.thickness,
    lambda:i.profile.lambda,
    exponent:i.profile.exponent,
    rotationDeg:i.profile.rotationDeg
  };
}

function loadMemberIntoEditor(memberId,{station=null}={}){
  const member=canonicalMemberId(memberId);
  const draft=memberDrafts[member]||{
    station:Number(station??$("station").value??.35),
    profile:memberSectionSpec(member,Number(station??$("station").value??.35),baseline),
    dirty:false
  };
  memberDrafts=updateMemberDraft(memberDrafts,member,draft);
  $("station").value=Number(station??draft.station);
  const p=draft.profile||memberSectionSpec(member,+$("station").value,baseline);
  $("profileFamily").value=p.family;
  $("kammChord").value=Number(p.chord).toFixed(2);
  $("kammThickness").value=Number(p.thickness).toFixed(2);
  $("kammLambda").value=Number(p.lambda??.75).toFixed(3);
  $("superExp").value=Number(p.exponent??2.5).toFixed(2);
  $("profileRotation").value=Number(p.rotationDeg??0).toFixed(2);
  $("profilePreset").value="";
  updateFamilyVisibility();
}

function captureActiveMemberDraft({dirty=true}={}){
  const member=canonicalMemberId(activeFrameMember);
  const existing=memberDrafts[member]||{};
  memberDrafts=updateMemberDraft(memberDrafts,member,{
    ...existing,
    station:+$("station").value,
    profile:editorProfileConfig(),
    dirty:dirty||Boolean(existing.dirty)
  });
  return memberDrafts[member];
}

function memberDraft(memberId){
  const member=canonicalMemberId(memberId);
  if(member===activeFrameMember){
    return {station:+$("station").value,profile:editorProfileConfig(),dirty:Boolean(memberDrafts[member]?.dirty)};
  }
  return memberDrafts[member];
}

function memberIsAtReference(memberId,draft=memberDraft(memberId)){
  if(!draft)return true;
  const spec=memberSectionSpec(memberId,draft.station,baseline);
  return profileMatchesSpec(draft.profile,spec);
}

function isKammBaselineForStation(){
  return memberIsAtReference("DOWN_TUBE");
}

function loftInputs(){
  return {
    enabled:$("loftEnabled").checked,
    continuity:$("loftContinuity").value,
    ringCount:+$("loftRings").value,
    pointsPerRing:+$("loftPoints").value,
    twistDeg:+$("loftTwist").value,
    useCurrent:$("loftUseCurrent").checked,
    wireframe:$("loftWireframe").checked
  };
}

function isExactControlledLoftOverride(draft=memberDraft("DOWN_TUBE")){
  if(!draft)return false;
  const row=baseline.k75.section_morph.find(r=>Math.abs(Number(r[0])-draft.station)<1e-8);
  const p=draft.profile;
  return !!row
    && p.family==="KAMM_NACA"
    && approx(p.chord,Number(row[1]),.05)
    && approx(p.thickness,Number(row[2]),.05)
    && approx(p.lambda,baseline.k75.lambda,.0005)
    && approx(p.rotationDeg,0,.0005);
}

function hasMemberShapeOverrides(){
  return Object.entries(memberDrafts).some(([member,draft])=>draft?.dirty&&!memberIsAtReference(member,draft));
}

function currentMemberOverrides(){
  if(!loftInputs().useCurrent)return {};
  const overrides={};
  for(const [draftKey,draft] of Object.entries(memberDrafts)){
    const member=canonicalMemberId(draftKey);
    if(!FRAME_MEMBER_LIBRARY[member]||draft?.member&&canonicalMemberId(draft.member)!==member)continue;
    if(!draft?.dirty)continue;
    const profile=buildTubeProfile({...draft.profile,samples:180});
    overrides[member]={
      station:draft.station,
      profile,
      authorityMatch:member==="DOWN_TUBE"&&isExactControlledLoftOverride(draft)
    };
  }
  return overrides;
}

function hasDatumOverrides(){
  return Object.values(datumOverrides).some(d=>Math.abs(Number(d?.x||0))>.0005||Math.abs(Number(d?.y||0))>.0005||Math.abs(Number(d?.z||0))>.0005);
}

function loftGeometryIsBridgeSafe(){
  const li=loftInputs();
  return li.continuity==="C2"
    && approx(li.twistDeg,0,.0005)
    && !hasMemberShapeOverrides()
    && !hasDatumOverrides()
    && approx(+$("seatstayDrop").value,0,.0005)
    && approx(+$("headAngle").value,currentSize().ha,.05);
}

function isBaselineVariant(){
  const i=inputs(),g=currentSize();
  return approx(i.wheelbase,g.wheelbase_reference,.05)
    && approx(i.chainstay,g.cs,.05)
    && approx(i.seatTubeLength,g.seat_tube,.05)
    && approx(i.bbDrop,g.bb_drop,.05)
    && approx(i.crankLength,g.crank,.05)
    && approx(i.forkOffset,g.fork_offset,.05)
    && approx(i.headAngleDeg,g.ha,.05)
    && approx(i.junctionDeltaX,0)
    && approx(i.junctionDeltaY,0)
    && approx(i.junctionDeltaZ,0)
    && approx(i.seatstayDropMm,0,.05)
    && !hasDatumOverrides()
    && !hasMemberShapeOverrides()
    && isKammBaselineForStation()
    && loftGeometryIsBridgeSafe();
}

function currentDownTubeOverride(){
  return currentMemberOverrides().DOWN_TUBE||null;
}

function currentLoft(preview){
  const li=loftInputs();
  const override=currentDownTubeOverride();
  return buildK75Loft({
    baseline,
    start:preview.nodes.bb,
    end:preview.nodes.junction,
    continuity:li.continuity,
    ringCount:li.ringCount,
    pointsPerRing:li.pointsPerRing,
    twistDeg:li.twistDeg,
    override
  });
}

function updateVisualPreview(){
  const i=inputs();
  const preview=computePreviewGeometry({size:currentSize(),inputs:i});
  latestPreview=preview;
  $("seatstay").value=preview.dimensions.seatstay.toFixed(1);
  viewer.updatePreview(preview,{
    dirty:state.cad.status!=="SOLVED",
    tyreHeight:i.tyre.inflatedHeight,
    tyreWidth:i.tyre.inflatedWidth,
    showSkeleton:false
  });
  const li=loftInputs();
  try{
    const memberOverrides=currentMemberOverrides();
    latestLoft=currentLoft(preview);
    latestFrameSurfaceModel=buildVaeaFrameSurfaces({
      baseline,
      preview,
      downTubeOverride:memberOverrides.DOWN_TUBE||null,
      memberOverrides,
      continuity:li.continuity,
      downTubeRingCount:li.ringCount,
      downTubePoints:li.pointsPerRing,
      downTubeTwistDeg:li.twistDeg
    });
    loftError=null;
    viewer.clearLoft();
    viewer.updateFrameSurfaces(latestFrameSurfaceModel,{
      visible:li.enabled,
      wireframe:li.wireframe,
      opacity:.91
    });
    viewer.highlightFrameMember(activeFrameMember,{notify:false});
    engineeringSuite?.refreshGeometry();
  }catch(err){
    latestLoft=null;
    latestFrameSurfaceModel=null;
    loftError=err;
    viewer.clearLoft();
    viewer.clearFrameSurfaces();
  }
}

function geometryChanged(reason="geometry edited",{captureMember=false}={}){
  if(captureMember)captureActiveMemberDraft({dirty:true});
  invalidateFrom(state,"geometry",reason);
  resultPayload=null;
  resultRegistry.clear();
  analysisStudio?.clear();
  viewer.resetMaterial();
  viewer.setResultMode(false);
  clearResultLegend();
  $("profilePreset").value="";
  $("resultStatus").className="warning";
  $("resultStatus").textContent="STALE / UNSOLVED — geometry changed; regenerate/re-solve before loading engineering results.";
  updateVisualPreview();
  render();
}

function syncDatumInputs(){
  const d=datumOverrides[selectedDatum]||{x:0,y:0,z:0};
  $("datumX").value=Number(d.x||0);
  $("datumY").value=Number(d.y||0);
  $("datumZ").value=Number(d.z||0);
}

function updateSelectedDatum(){
  datumOverrides[selectedDatum]={
    x:+$("datumX").value||0,
    y:+$("datumY").value||0,
    z:+$("datumZ").value||0
  };
  geometryChanged("datum override: "+selectedDatum);
}

function renderDatumStudio(){
  const node=latestPreview?.nodes?.[selectedDatum];
  const d=datumOverrides[selectedDatum]||{x:0,y:0,z:0};
  if(node){
    $("datumReadout").textContent=
      `DATUM          ${selectedDatum}\n`+
      `LIVE XYZ       ${node.x.toFixed(2)} / ${node.y.toFixed(2)} / ${node.z.toFixed(2)} mm\n`+
      `LOCAL OFFSET   ${Number(d.x||0).toFixed(2)} / ${Number(d.y||0).toFixed(2)} / ${Number(d.z||0).toFixed(2)} mm\n`+
      `STATUS         ${Math.abs(d.x||0)+Math.abs(d.y||0)+Math.abs(d.z||0)>0?"DEVELOPMENT OVERRIDE":"BASE DATUM"}`;
  }
  const drop=Number($("seatstayDrop").value||0);
  $("dssStatus").textContent=drop>0
    ?`DSS+ ACTIVE · ${drop.toFixed(1)} mm drop along seat-tube axis · DEVELOPMENT / UNFROZEN`
    :"UNFROZEN · 0 mm · conventional top attachment";
}

function revisionRecord(){
  return governance.revisions.find(row=>row.id===authorityRevision)||governance.revisions[1];
}

function renderRevisionContext(){
  const row=revisionRecord();
  $("revisionContext").innerHTML=
    `<div class="governance-line"><span>Selected view</span><b>${row.label}</b></div>`+
    `<div class="governance-line"><span>Role</span><b>${String(row.role).replaceAll("_"," ")}</b></div>`+
    `<div class="governance-line"><span>State</span><b class="status-${String(row.state).toLowerCase()}">${row.state}</b></div>`+
    `<p>${row.note}</p>`+
    (row.id==="5.3.9 E-K75"
      ? `<p class="governance-caution">This is the live frame-geometry authority used by the parametric controls.</p>`
      : `<p class="governance-caution">Context/compare view only. Changing this selector does not silently rewrite the active E-K75 geometry.</p>`);
}

function renderInterfaceRegister(){
  $("interfaceRegister").innerHTML=governance.interfaces.map(row=>{
    const klass=String(row.state).toLowerCase().replaceAll("_","-");
    return `<article class="interface-card">
      <div class="interface-head"><b>${row.id} · ${row.label}</b><span class="${klass}">${row.state}</span></div>
      <p>${row.requirement}</p>
      <small>${row.evidence}</small>
    </article>`;
  }).join("");
}

function renderMaterialQualification(){
  const cards=Object.entries(materials.cards||{});
  const qualified=cards.filter(([,card])=>card.cltReady&&card.failureReady).length;
  const stiffnessOnly=cards.filter(([,card])=>card.cltReady&&!card.failureReady).length;
  const cardHtml=cards.map(([id,card])=>{
    const missing=[
      card.E1==null?"E1":null,card.E2==null?"E2":null,card.v12==null?"ν12":null,card.G12==null?"G12":null,
      card.Xt==null?"Xt":null,card.Xc==null?"Xc":null,card.Yt==null?"Yt":null,card.Yc==null?"Yc":null,
      card.S==null?"S12":null,card.thickness==null?"cured ply t":null
    ].filter(Boolean);
    return `<article class="material-card">
      <b>${card.label}</b>
      <span>${card.failureReady?"FAILURE READY":card.cltReady?"STIFFNESS ONLY":"INCOMPLETE"}</span>
      <small>${missing.length?"Missing: "+missing.join(", "):"Required orthotropic fields present"}</small>
    </article>`;
  }).join("");
  const required=governance.materialQualificationRequired.map(x=>`<li>${x}</li>`).join("");
  const blocked=Object.entries(materials.blocked_families||{}).map(([id,note])=>`<li><b>${id}</b> — ${note}</li>`).join("");
  $("materialQualification").innerHTML=
    `<div class="qualification-summary">
       <span>Cards ${cards.length}</span><span>Stiffness-only ${stiffnessOnly}</span><span>Failure-ready ${qualified}</span>
     </div>
     <div class="governance-warning">Failure criteria remain blocked where strength/shear/process allowables are incomplete. Published fibre values are not silently promoted to laminate allowables.</div>
     <div class="material-card-grid">${cardHtml}</div>
     <details><summary>Required qualification dataset</summary><ul class="gate-list">${required}</ul></details>
     <details><summary>Blocked / incomplete families</summary><ul class="gate-list">${blocked}</ul></details>`;
}

function renderManufacturingValidationState(){
  $("manufacturingValidationState").innerHTML=
    `<div class="governance-line"><span>Laminate</span><b>${state.laminate.status}</b></div>`+
    `<div class="governance-line"><span>Manufacturing</span><b>${state.manufacturing.status}</b></div>`+
    `<div class="governance-line"><span>Validation</span><b>${state.validation.status}</b></div>`+
    `<p>Manufacturing cannot become current until the upstream laminate/geometry evidence is current. Validation remains downstream of manufactured prototype, QC/NDT and applicable physical-test evidence.</p>`;
}

function renderState(){
  $("stateStrip").innerHTML=Object.entries(state).map(([k,v])=>{const dev=k==="cad"&&v.status==="SOLVED"&&v.evidence?.cadAuthority?.releaseEligible===false;return `<span class="state ${dev?"reference":v.status.toLowerCase()}">${k.toUpperCase()} · ${dev?"DEV REF":v.status}</span>`;}).join("");
}

function renderMetrics(){
  const i=inputs(),d=derivedGeometry(i),g=currentSize();
  $("metrics").innerHTML=`
    <article><b>Size</b><strong>${size}</strong><small>Stack ${g.stack} · Reach ${g.reach}</small></article>
    <article><b>Trail</b><strong>${d.trail.toFixed(1)} mm</strong><small>HA ${i.headAngleDeg.toFixed(1)}° · offset ${i.forkOffset} mm</small></article>
    <article><b>Wheelbase</b><strong>${i.wheelbase.toFixed(1)} mm</strong><small>Front centre ${d.frontCentre.toFixed(1)} mm</small></article>
    <article><b>BB height</b><strong>${d.bbHeight.toFixed(1)} mm</strong><small>BB drop ${i.bbDrop} mm</small></article>
    <article><b>Crank ground clr.</b><strong>${d.crankGroundClearance.toFixed(1)} mm</strong><small>Crank ${i.crankLength} mm</small></article>
    <article><b>${memberLabel(activeFrameMember)}</b><strong>${familyLabel(i.profile.family)}</strong><small>${i.profile.chord.toFixed(1)} × ${i.profile.thickness.toFixed(1)} mm · rot ${i.profile.rotationDeg.toFixed(1)}°</small></article>`;
}

function seedKammFromStation({resetLambda=false,markClean=true}={}){
  const station=+$("station").value;
  const p=memberSectionSpec(activeFrameMember,station,baseline);
  $("profileFamily").value=p.family;
  $("kammChord").value=p.chord.toFixed(2);
  $("kammThickness").value=p.thickness.toFixed(2);
  if(resetLambda||p.family==="KAMM_NACA")$("kammLambda").value=Number(p.lambda??.75).toFixed(3);
  $("superExp").value=Number(p.exponent??2.5).toFixed(2);
  $("profileRotation").value=Number(p.rotationDeg??0).toFixed(2);
  memberDrafts=updateMemberDraft(memberDrafts,activeFrameMember,{
    station,
    profile:editorProfileConfig(),
    dirty:!markClean
  });
}

function currentTubeProfile(){
  const i=inputs();
  return buildTubeProfile({
    family:i.profile.family,
    chord:i.profile.chord,
    thickness:i.profile.thickness,
    lambda:i.profile.lambda,
    exponent:i.profile.exponent,
    rotationDeg:i.profile.rotationDeg,
    samples:180
  });
}

function combinedBounds(profiles){
  const valid=profiles.filter(Boolean);
  return {
    minX:Math.min(...valid.map(p=>p.bounds.minX)),
    maxX:Math.max(...valid.map(p=>p.bounds.maxX)),
    minY:Math.min(...valid.map(p=>p.bounds.minY)),
    maxY:Math.max(...valid.map(p=>p.bounds.maxY))
  };
}

function drawProfile(ctx,profile,bounds,{stroke="#5ad4ff",dash=[],lineWidth=2,fill=null}={}){
  const w=ctx.canvas.width,h=ctx.canvas.height,pad=25;
  const spanX=Math.max(bounds.maxX-bounds.minX,1),spanY=Math.max(bounds.maxY-bounds.minY,1);
  const scale=Math.min((w-pad*2)/spanX,(h-pad*2)/spanY);
  const ox=pad-bounds.minX*scale;
  const oy=h/2+(bounds.minY+bounds.maxY)*scale/2;
  ctx.save();
  ctx.setLineDash(dash);
  ctx.lineWidth=lineWidth;
  ctx.strokeStyle=stroke;
  if(fill)ctx.fillStyle=fill;
  ctx.beginPath();
  profile.points.forEach((p,idx)=>{
    const x=ox+p.x*scale,y=oy-p.y*scale;
    if(idx===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  });
  ctx.closePath();
  if(fill)ctx.fill();
  ctx.stroke();
  ctx.restore();
  return {scale,ox,oy};
}

function updateFamilyVisibility(){
  const family=$("profileFamily").value;
  document.querySelectorAll(".kamm-only").forEach(el=>el.hidden=family!=="KAMM_NACA");
  document.querySelectorAll(".super-only").forEach(el=>el.hidden=family!=="SUPERELLIPSE");
}

function renderCompare(){
  if(!compareA&&!compareB){
    $("compareStats").textContent="Capture two sections to compare area and stiffness geometry.";
    return;
  }
  if(compareA&&!compareB){
    $("compareStats").textContent=`A captured · ${familyLabel(compareA.family)} · area ${compareA.area.toFixed(1)} mm² · Ix ${sci(compareA.ix)} · Iy ${sci(compareA.iy)}\nCapture B to calculate deltas.`;
    return;
  }
  if(!compareA&&compareB){
    $("compareStats").textContent=`B captured · ${familyLabel(compareB.family)} · area ${compareB.area.toFixed(1)} mm² · Ix ${sci(compareB.ix)} · Iy ${sci(compareB.iy)}\nCapture A to calculate deltas.`;
    return;
  }
  const d=compareProfiles(compareA,compareB);
  $("compareStats").textContent=
    `A ${familyLabel(compareA.family)} → B ${familyLabel(compareB.family)}\n`+
    `area Δ ${d.areaDeltaMm2.toFixed(1)} mm² (${pct(d.areaDeltaPct)}) · perimeter ${pct(d.perimeterDeltaPct)}\n`+
    `Ix ${pct(d.ixDeltaPct)} · Iy ${pct(d.iyDeltaPct)} · Jp ${pct(d.polarDeltaPct)}\n`+
    `envelope width Δ ${d.widthDeltaMm.toFixed(2)} mm · height Δ ${d.heightDeltaMm.toFixed(2)} mm\n`+
    `NOTE: section inertias are geometry-only; composite ABD/ply stiffness is evaluated separately.`;
}

function renderTubeDesigner(){
  $("junctionXo").value=(+$("junctionX").value).toFixed(1)+" mm";
  $("junctionYo").value=(+$("junctionY").value).toFixed(1)+" mm";
  $("junctionZo").value=(+$("junctionZ").value).toFixed(1)+" mm";
  const station=+$("station").value;
  $("stationO").value=Math.round(station*100)+"%";
  updateFamilyVisibility();

  const member=canonicalMemberId(activeFrameMember);
  const label=memberLabel(member);
  $("tubeDesigner").dataset.activeMember=member;
  const editScope=$("memberEditScope");
  if(editScope)editScope.textContent=member==="DOWN_TUBE"
    ?"EDIT TARGET · DOWN TUBE ONLY — all other member drafts are locked"
    :"EDIT TARGET · "+label.toUpperCase()+" ONLY — DOWN TUBE IS LOCKED TO ITS OWN K75 DRAFT";
  const reference=memberSectionSpec(member,station,baseline);
  const note=$("memberAuthorityNote");
  if(note)note.textContent=member==="DOWN_TUBE"
    ?"Down tube uses the controlled K75 station family. Edited values remain a development override until CAD is regenerated."
    :member==="SEATPOST"
      ?"Seatpost is a separate 27.2 mm component envelope; it is not fused into the monocoque frame."
      :label+" uses a member-specific development section. Exact joint closure remains the loaded STEP authority.";
  const sweep=$("exportStationSweep");
  if(sweep)sweep.disabled=member!=="DOWN_TUBE";

  const ctx=$("kammCanvas").getContext("2d");
  ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  try{
    const p=currentTubeProfile();
    let parent=null;
    if(p.family==="KAMM_NACA"){
      parent=buildTubeProfile({
        family:"KAMM_NACA",
        chord:p.parentChord,
        thickness:inputs().profile.thickness,
        lambda:1,
        exponent:2,
        rotationDeg:p.rotationDeg,
        samples:200
      });
    }
    const profiles=[p,parent,compareA,compareB].filter(Boolean);
    const bounds=combinedBounds(profiles);
    ctx.save();
    ctx.strokeStyle="#243746";ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(18,ctx.canvas.height/2);ctx.lineTo(ctx.canvas.width-18,ctx.canvas.height/2);ctx.stroke();
    ctx.restore();

    if(parent)drawProfile(ctx,parent,bounds,{stroke:"#526578",dash:[5,5],lineWidth:1.1});
    if(compareA)drawProfile(ctx,compareA,bounds,{stroke:"#8aa3b5",dash:[3,4],lineWidth:1});
    if(compareB)drawProfile(ctx,compareB,bounds,{stroke:"#c29a5b",dash:[3,4],lineWidth:1});
    drawProfile(ctx,p,bounds,{stroke:"#5ad4ff",lineWidth:2.5,fill:"rgba(90,212,255,.08)"});

    const i=inputs();
    const wall=uniformWallEstimate(p,{wallThicknessMm:i.profile.wallThicknessMm,densityGcm3:i.profile.densityGcm3});
    const kammLine=p.family==="KAMM_NACA"
      ?`parent chord ${p.parentChord.toFixed(3)} mm · λ ${p.lambda.toFixed(3)} · tail ${p.tailThickness.toFixed(2)} mm · tail/t ${(p.tailThicknessRatio*100).toFixed(1)}%`
      :p.family==="SUPERELLIPSE"
        ?`superellipse n ${p.exponent.toFixed(2)} · rotation ${p.rotationDeg.toFixed(1)}°`
        :`ellipse · rotation ${p.rotationDeg.toFixed(1)}°`;
    const referenceMatch=profileMatchesSpec(i.profile,reference);
    const relief=member==="DOWN_TUBE"?k75SectionAt(baseline,station).relief:null;

    $("kammStats").textContent=
      `${label.toUpperCase()} · station ${(station*100).toFixed(0)}% | reference envelope ${reference.chord.toFixed(1)} × ${reference.thickness.toFixed(1)} mm${relief==null?"":" | relief "+relief.toFixed(2)+" mm"}\n`+
      `${familyLabel(p.family)} · edited envelope ${p.bounds.width.toFixed(2)} × ${p.bounds.height.toFixed(2)} mm\n`+
      `${kammLine}\n`+
      `area ${p.area.toFixed(1)} mm² · perimeter ${p.perimeter.toFixed(1)} mm · centroid (${p.centroid.x.toFixed(2)}, ${p.centroid.y.toFixed(2)}) mm\n`+
      `Ix ${sci(p.ix)} · Iy ${sci(p.iy)} · Ixy ${sci(p.ixy)} mm⁴ · principal ${p.principalAngleDeg.toFixed(2)}°\n`+
      `uniform-wall estimate: ${wall.massPerMetreG.toFixed(1)} g/m @ ${wall.wallThicknessMm.toFixed(2)} mm, ${wall.densityGcm3.toFixed(2)} g/cm³\n`+
      `member reference match: ${referenceMatch?"YES":"NO — DEVELOPMENT OVERRIDE"}`;

    const activeSurfaces=latestFrameSurfaceModel?.surfaces?.filter(s=>canonicalMemberId(s.memberGroup||s.id)===member)||[];
    const surfaceArea=activeSurfaces.reduce((sum,s)=>sum+Number(s.surfaceAreaMm2||0),0);
    const activeBlock=activeSurfaces.length
      ?`ACTIVE MEMBER   ${label.toUpperCase()}\nSURFACES        ${activeSurfaces.map(s=>s.id).join(" / ")}\nSURFACE AREA    ${surfaceArea.toFixed(0)} mm²\n\n`
      :"";
    $("tubeEngineering").textContent=
      activeBlock+
      `${label.toUpperCase()} PROFILE EDITOR\n`+
      `PROFILE FAMILY  ${familyLabel(p.family)}\n`+
      `ENVELOPE        ${p.bounds.width.toFixed(3)} × ${p.bounds.height.toFixed(3)} mm\n`+
      `AREA            ${p.area.toFixed(3)} mm²\n`+
      `PERIMETER       ${p.perimeter.toFixed(3)} mm\n`+
      `Ix / Iy         ${sci(p.ix)} / ${sci(p.iy)} mm⁴\n`+
      `I1 / I2         ${sci(p.i1)} / ${sci(p.i2)} mm⁴\n`+
      `Jp (geom.)      ${sci(p.polarCentroid)} mm⁴\n`+
      `PRINCIPAL AXIS  ${p.principalAngleDeg.toFixed(3)}°\n`+
      `MASS EST.       ${wall.massPerMetreG.toFixed(1)} g/m\n`+
      `CAD JOINT       ${stepLoaded?"STEP REFERENCE LOADED":"LOAD FRAMESET STEP"}\n`+
      `LAMINATE ABD    SEPARATE SOLVER GATE`;
  }catch(err){
    $("kammStats").textContent="PROFILE INVALID — "+err.message;
    $("tubeEngineering").textContent="PROFILE INVALID — "+err.message;
  }
  renderCompare();
}

function downloadText(filename,content,type="text/plain"){
  const blob=new Blob([content],{type});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),0);
}

function profileExportMeta(){
  return {
    configuration:baseline.configuration_id,
    size,
    member:canonicalMemberId(activeFrameMember),
    station:+$("station").value,
    status:"DEVELOPMENT_NOT_RELEASED",
    authority_match:memberIsAtReference(activeFrameMember)
  };
}

function renderLoftStats(){
  if(loftError){
    $("loftStats").textContent="LOFT INVALID — "+loftError.message;
    return;
  }
  if(!latestLoft){
    $("loftStats").textContent="Loft preview not generated.";
    return;
  }
  const l=latestLoft;
  const triangles=l.indices.length/3;
  $("loftStats").textContent=
    `path ${l.path.lengthMm.toFixed(1)} mm · ${l.ringCount} rings × ${l.pointsPerRing} points · ${triangles} triangles\n`+
    `morph ${l.continuity} (order ${l.continuityOrder}) · twist ${l.twistDeg.toFixed(1)}° · surface ${l.surfaceAreaMm2.toFixed(0)} mm²\n`+
    `section area ${l.sectionEnvelope.minAreaMm2.toFixed(1)} → ${l.sectionEnvelope.maxAreaMm2.toFixed(1)} mm²\n`+
    `controls ${l.controls.length} · authority ${l.authorityMatch?"CONTROLLED STATION SET":"DEVELOPMENT OVERRIDE"}\n`+
    `frame surfaces ${latestFrameSurfaceModel?.surfaces?.length??0} members · active ${activeFrameMember}\n`+
    `CAD G1/G2 certification: NO — development parametric mesh only`;
}

function renderTrace(){
  const i=inputs();
  $("trace").textContent=
    `BASELINE: ${baseline.configuration_id}\n`+
    `AXES: X fore/aft · Y transverse · Z up\n`+
    `DT/HT shifted E-K75 junction = datum zero\n`+
    `CURRENT: HA ${i.headAngleDeg.toFixed(1)}° · ΔX ${i.junctionDeltaX.toFixed(1)} / ΔY ${i.junctionDeltaY.toFixed(1)} / ΔZ ${i.junctionDeltaZ.toFixed(1)} mm\n`+
    `MEMBER: ${memberLabel(activeFrameMember).toUpperCase()} · ${familyLabel(i.profile.family)} · ${i.profile.chord.toFixed(2)} × ${i.profile.thickness.toFixed(2)} mm · rot ${i.profile.rotationDeg.toFixed(2)}°\n`+
    `SECTION: ${memberIsAtReference(activeFrameMember)?"MEMBER REFERENCE MATCH":"DEVELOPMENT OVERRIDE"}\n`+
    `LOFT: ${latestLoft?latestLoft.continuity+" · "+(latestLoft.authorityMatch?"CONTROLLED DT":"DEVELOPMENT DT"):"INVALID/UNAVAILABLE"}\n`+
    `DSS+: ${i.seatstayDropMm>0?i.seatstayDropMm.toFixed(1)+" mm DROP · DEVELOPMENT":"0 mm · UNFROZEN"}\n`+
    `DATUM OVERRIDES: ${hasDatumOverrides()?"ACTIVE":"NONE"}\n`+
    `VISUAL: ${stepLoaded?"STEP = primary monocoque; cyan = selected development member":"development envelope only; load STEP for exact monocoque"}\n`+
    `RESULT FIELD: ${resultPayload?.field||"UNSOLVED"}`;
}

function renderPreviewBadge(){
  const b=$("previewBadge");
  const source=$("stepSource");
  if(!stepLoaded){
    b.textContent="DEVELOPMENT ENVELOPE · LOAD STEP";
    b.className="preview-badge";
    if(source)source.textContent="Exact monocoque source: "+DEFAULT_STEP_ASSET.split("/").at(-1);
  }else if(state.cad.status==="SOLVED"&&state.cad.evidence?.cadAuthority?.releaseEligible===false){
    const ref=state.cad.evidence?.cadAuthority?.developmentReference;
    b.textContent="STEP DEV REF · "+(stepReferenceMeta?.size||size);
    b.className="preview-badge reference";
    if(source)source.textContent=(stepReferenceMeta?.fileName||"STEP")+" · "+(ref?.id||"recognized development reference")+" · ANALYSIS ONLY / NOT RELEASE AUTHORITY";
  }else if(state.cad.status==="SOLVED"){
    b.textContent="STEP PRIMARY · "+(stepReferenceMeta?.size||size);
    b.className="preview-badge solved";
    if(source)source.textContent=(stepReferenceMeta?.fileName||"STEP")+" · frame/fork/seatpost B-rep reference";
  }else{
    b.textContent="STEP REFERENCE · CAD STALE";
    b.className="preview-badge stale";
    if(source)source.textContent=(stepReferenceMeta?.fileName||"STEP")+" · reference only; controls or selected size differ";
  }
}

function miniFrameSvg(preview,{wire=false}={}){
  const tubes=preview?.tubes||[];
  if(!tubes.length)return "";
  const pts=tubes.flatMap(t=>[t.a,t.b]).filter(Boolean);
  const minX=Math.min(...pts.map(p=>p.x)),maxX=Math.max(...pts.map(p=>p.x));
  const minZ=Math.min(...pts.map(p=>p.z)),maxZ=Math.max(...pts.map(p=>p.z));
  const spanX=Math.max(1,maxX-minX),spanZ=Math.max(1,maxZ-minZ);
  const vbW=180,vbH=90,padX=14,padY=10;
  const scale=Math.min((vbW-padX*2)/spanX,(vbH-padY*2)/spanZ);
  const usedW=spanX*scale,usedH=spanZ*scale;
  const ox=(vbW-usedW)/2-minX*scale;
  const oy=(vbH-usedH)/2+maxZ*scale;
  const project=p=>({x:ox+p.x*scale,y:oy-p.z*scale});
  const stroke=wire?"#2587ad":"#35cfff";
  const secondary=wire?"#1a607c":"#1c718f";
  const lines=tubes.map(t=>{
    const a=project(t.a),b=project(t.b);
    const isFork=String(t.id).startsWith("FORK");
    const sw=Math.max(1.8,Math.min(4.6,Number(t.r||8)*.18));
    return `<line x1="${a.x.toFixed(2)}" y1="${a.y.toFixed(2)}" x2="${b.x.toFixed(2)}" y2="${b.y.toFixed(2)}" stroke="${isFork?secondary:stroke}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"/>`;
  }).join("");
  const bb=preview.nodes?.bb?project(preview.nodes.bb):null;
  const bbNode=bb?`<circle cx="${bb.x.toFixed(2)}" cy="${bb.y.toFixed(2)}" r="3.1" fill="none" stroke="${stroke}" stroke-width="1.5"/>`:"";
  return `<svg viewBox="0 0 ${vbW} ${vbH}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g fill="none">${lines}${bbNode}</g></svg>`;
}

function renderDashboardCompanion(){
  const i=inputs(),g=currentSize(),d=derivedGeometry(i);
  const key=document.getElementById("dashboardKeyDimensions");
  if(key){
    const rows=[
      ["Reach",g.reach.toFixed(0)+" mm"],
      ["Stack",g.stack.toFixed(0)+" mm"],
      ["Head Angle",i.headAngleDeg.toFixed(1)+"°"],
      ["Seat Angle",g.sa.toFixed(1)+"°"],
      ["BB Drop",i.bbDrop.toFixed(0)+" mm"],
      ["Front Centre",d.frontCentre.toFixed(1)+" mm"],
      ["Wheelbase",i.wheelbase.toFixed(1)+" mm"],
      ["Trail",d.trail.toFixed(1)+" mm"],
      ["Tyre","700 × "+i.tyre.inflatedWidth.toFixed(0)]
    ];
    key.innerHTML=rows.map(([a,b])=>`<div><span>${a}</span><b>${b}</b></div>`).join("");
  }

  const el=document.getElementById("dashboardSectionSummary");
  if(el){
    try{
      const p=currentTubeProfile();
      const wall=uniformWallEstimate(p,{
        wallThicknessMm:i.profile.wallThicknessMm,
        densityGcm3:i.profile.densityGcm3
      });
      el.textContent=
        `${familyLabel(p.family)}\n`+
        `Envelope  ${p.bounds.width.toFixed(2)} × ${p.bounds.height.toFixed(2)} mm\n`+
        `Area      ${p.area.toFixed(1)} mm²\n`+
        `Ix        ${sci(p.ix)} mm⁴\n`+
        `Iy        ${sci(p.iy)} mm⁴\n`+
        `Mass est. ${wall.massPerMetreG.toFixed(1)} g/m`;
      const canvas=document.getElementById("dashboardSectionCanvas");
      if(canvas){
        const ctx=canvas.getContext("2d");
        ctx.clearRect(0,0,canvas.width,canvas.height);
        drawProfile(ctx,p,p.bounds,{stroke:"#7edcff",lineWidth:2,fill:"rgba(74,178,221,.12)"});
      }
    }catch(err){
      el.textContent="Section summary unavailable — "+err.message;
    }
  }

  const clearance=document.getElementById("clearanceAnalysis");
  if(clearance){
    clearance.textContent=
      `HEAD ANGLE      ${i.headAngleDeg.toFixed(1)}°\n`+
      `FORK OFFSET     ${i.forkOffset.toFixed(1)} mm\n`+
      `TYRE ENVELOPE   ${i.tyre.inflatedWidth.toFixed(1)} mm width\n`+
      `MINIMUM GATE    ${baseline.clearance_gate_mm.minimum.toFixed(1)} mm\n`+
      `PREFERRED       ${baseline.clearance_gate_mm.preferred[0]}–${baseline.clearance_gate_mm.preferred[1]} mm\n`+
      `EXACT SURFACE   ${state.clearance.status==="SOLVED"?"SOLVED":"UNSOLVED / STALE"}`;
  }

  const tiles=[...document.querySelectorAll(".result-tile")];
  const activeKey=resultPayload?resultFieldKey(resultPayload.field):null;
  for(const tile of tiles){
    const glyph=tile.querySelector(".mini-frame-glyph");
    if(glyph)glyph.innerHTML=miniFrameSvg(latestPreview,{wire:glyph.classList.contains("wire")});
    const span=tile.querySelector("span"),small=tile.querySelector("small");
    if(!span||!small)continue;
    const slot=resultRegistry.get(tile.dataset.result);
    tile.classList.toggle("result-loaded",Boolean(slot));
    tile.classList.toggle("result-active",Boolean(slot)&&tile.dataset.result===activeKey);
    if(slot){
      span.textContent=`${Number(slot.result.min).toPrecision(3)} → ${Number(slot.result.max).toPrecision(3)}`;
      small.textContent=slot.payload.source?.load_case||"Validated result loaded";
    }else{
      span.textContent="NO DATA";
      small.textContent="Load validated solver result JSON";
    }
  }

  const req=document.getElementById("plyRequirementRows");
  if(req){
    const suite=engineeringSuite?.getState?.();
    const analysis=suite?.laminateAnalysis;
    const regions=[
      "Head Tube (Upper)","Head Tube (Lower)","Down Tube","Top Tube","Seat Tube",
      "BB Junction","Chainstays","Seatstays","Dropout Area","Fork (Crown)","Fork (Blades)"
    ];
    const basePly=suite?.plyBook?.plies?.length?String(suite.plyBook.plies.length)+" explicit plies":"—";
    req.innerHTML=regions.map(region=>{
      const analysisLabel=analysis?.governing&&region==="Down Tube"
        ?`FI ${Number(analysis.governing.failure?.FI).toFixed(3)}`
        :"—";
      const status=analysis?.governing&&region==="Down Tube"
        ?(analysis.status==="PASS"?"BASE / REVIEW":"REINFORCE / REVIEW")
        :"UNSOLVED";
      return `<div class="ply-grid"><span>${region}</span><span>${basePly}</span><span>${analysisLabel}</span><span class="ply-status ${status==="UNSOLVED"?"pending":analysis?.status==="PASS"?"base":"reinforce"}">${status}</span></div>`;
    }).join("");
  }

  syncQuickChoices();
}

function render(){
  renderState();
  renderMetrics();
  renderDatumStudio();
  renderTubeDesigner();
  renderLoftStats();
  renderTrace();
  renderRevisionContext();
  renderInterfaceRegister();
  renderMaterialQualification();
  renderManufacturingValidationState();
  renderPreviewBadge();
  renderDashboardCompanion();
  engineeringSuite?.render();
  plyArchitectureStudio?.render();
}

function applyPreset(id){
  const p=TUBE_PROFILE_PRESETS[id];
  if(!p)return;
  $("profileFamily").value=p.family;
  $("kammChord").value=p.chord;
  $("kammThickness").value=p.thickness;
  $("kammLambda").value=p.lambda;
  $("superExp").value=p.exponent;
  $("profileRotation").value=p.rotationDeg;
  $("profilePreset").value=id;
  updateFamilyVisibility();
  captureActiveMemberDraft({dirty:true});
  geometryChanged(`${memberLabel(activeFrameMember)} profile preset ${id}`);
}

$("authorityRevision").addEventListener("change",e=>{
  authorityRevision=e.target.value;
  renderRevisionContext();
});
$("size").addEventListener("change",e=>loadSize(e.target.value));
["tyreW","tyreH","wheelbase","chainstay","seatstay","seatTubeLength","bbDrop","crank","offset","headAngle","junctionX","junctionY","junctionZ","seatstayDrop"].forEach(id=>{
  $(id).addEventListener("input",()=>geometryChanged(id+" changed"));
});
["profileFamily","kammChord","kammThickness","kammLambda","superExp","profileRotation"].forEach(id=>{
  $(id).addEventListener("input",()=>geometryChanged(memberLabel(activeFrameMember)+" "+id+" changed",{captureMember:true}));
});
$("station").addEventListener("input",()=>{
  const station=+$("station").value;
  const wasDirty=Boolean(memberDrafts[activeFrameMember]?.dirty);
  memberDrafts=updateMemberDraft(memberDrafts,activeFrameMember,{
    station,
    profile:memberSectionSpec(activeFrameMember,station,baseline),
    dirty:false
  });
  loadMemberIntoEditor(activeFrameMember,{station});
  geometryChanged(memberLabel(activeFrameMember)+" station changed",{captureMember:false});
  if(wasDirty)$("resultStatus").textContent="Selected-member station changed; the prior local section override was cleared.";
});
["wallThickness","profileDensity"].forEach(id=>$(id).addEventListener("input",render));
["loftContinuity","loftTwist","loftUseCurrent"].forEach(id=>$(id).addEventListener("input",()=>geometryChanged(id+" changed")));
["loftRings","loftPoints","loftEnabled","loftWireframe"].forEach(id=>$(id).addEventListener("input",()=>{updateVisualPreview();render();}));
$("datumSelect").addEventListener("change",e=>{
  selectedDatum=e.target.value;
  syncDatumInputs();
  renderDatumStudio();
  viewer.highlightFrameMember(
    selectedDatum==="seatstayAttach"?"SEATSTAY_L":
    selectedDatum==="headTop"||selectedDatum==="headBottom"?"HEAD_TUBE":
    selectedDatum==="seatTop"?"SEAT_TUBE":
    selectedDatum==="forkMid"||selectedDatum==="front"?"FORK_BLADE_L":
    selectedDatum==="rear"?"CHAINSTAY_L":
    selectedDatum==="bb"?"BB_SHELL":"DOWN_TUBE"
  );
});
["datumX","datumY","datumZ"].forEach(id=>$(id).addEventListener("input",updateSelectedDatum));
$("datumReset").addEventListener("click",()=>{
  datumOverrides[selectedDatum]={x:0,y:0,z:0};
  syncDatumInputs();
  geometryChanged("reset datum: "+selectedDatum);
});
$("datumResetAll").addEventListener("click",()=>{
  datumOverrides={};
  syncDatumInputs();
  geometryChanged("reset all datum overrides");
});

$("profilePreset").addEventListener("change",e=>applyPreset(e.target.value));

$("resetEk75").addEventListener("click",()=>loadSize(size));
$("kammFromStation").addEventListener("click",()=>{
  seedKammFromStation({resetLambda:true,markClean:true});
  updateFamilyVisibility();
  geometryChanged(memberLabel(activeFrameMember)+" loaded its reference station section");
});
$("kammReset").addEventListener("click",()=>{
  const station=+$("station").value;
  memberDrafts=updateMemberDraft(memberDrafts,activeFrameMember,{
    station,
    profile:memberSectionSpec(activeFrameMember,station,baseline),
    dirty:false
  });
  loadMemberIntoEditor(activeFrameMember);
  geometryChanged(memberLabel(activeFrameMember)+" reset to member reference");
});

$("saveProfileA").addEventListener("click",()=>{try{compareA=currentTubeProfile();render();}catch(e){alert(e.message);}});
$("saveProfileB").addEventListener("click",()=>{try{compareB=currentTubeProfile();render();}catch(e){alert(e.message);}});
$("clearCompare").addEventListener("click",()=>{compareA=null;compareB=null;render();});

$("exportKammDxf").addEventListener("click",()=>{try{
  const p=currentTubeProfile();downloadText(`VELOXIS_${canonicalMemberId(activeFrameMember)}_${size}_S${Math.round(inputs().station*100)}.dxf`,profileToDxf(p),"application/dxf");
}catch(e){alert("Profile export blocked: "+e.message);}});
$("exportKammSvg").addEventListener("click",()=>{try{
  const p=currentTubeProfile();downloadText(`VELOXIS_${canonicalMemberId(activeFrameMember)}_${size}_S${Math.round(inputs().station*100)}.svg`,profileToSvg(p),"image/svg+xml");
}catch(e){alert("Profile export blocked: "+e.message);}});
$("exportKammCsv").addEventListener("click",()=>{try{
  const p=currentTubeProfile();downloadText(`VELOXIS_${canonicalMemberId(activeFrameMember)}_${size}_S${Math.round(inputs().station*100)}.csv`,profileToCsv(p),"text/csv");
}catch(e){alert("Profile export blocked: "+e.message);}});
$("exportKammJson").addEventListener("click",()=>{try{
  const p=currentTubeProfile();downloadText(`VELOXIS_${canonicalMemberId(activeFrameMember)}_${size}_S${Math.round(inputs().station*100)}.json`,profileToJson(p,profileExportMeta()),"application/json");
}catch(e){alert("Profile export blocked: "+e.message);}});

$("exportStationSweep").addEventListener("click",()=>{
  try{
    const stations=[...new Set(baseline.k75.section_morph.map(x=>x[0]))].sort((a,b)=>a-b);
    const sections=stations.map(s=>{
      const k=k75SectionAt(baseline,s);
      const p=buildTubeProfile({family:"KAMM_NACA",chord:k.length,thickness:k.thickness,lambda:baseline.k75.lambda,rotationDeg:0,samples:180});
      return {
        station:s,
        wheel_relief_mm:k.relief,
        chord_mm:k.length,
        thickness_mm:k.thickness,
        parent_chord_mm:p.parentChord,
        tail_thickness_mm:p.tailThickness,
        area_mm2:p.area,
        perimeter_mm:p.perimeter,
        ix_mm4:p.ix,
        iy_mm4:p.iy,
        coordinates_mm:p.points
      };
    });
    downloadText("VELOXIS_R539_EK75_CONTROLLED_STATION_SWEEP.json",JSON.stringify({
      schema:"veloxis.k75.station-sweep.v1",
      configuration:baseline.configuration_id,
      status:"DEVELOPMENT_NOT_RELEASED",
      lambda:baseline.k75.lambda,
      sections
    },null,2),"application/json");
  }catch(e){alert("Station sweep export blocked: "+e.message);}
});

$("exportLoftObj").addEventListener("click",()=>{try{
  if(!latestLoft)throw loftError||new Error("loft unavailable");
  downloadText(`VELOXIS_K75_LOFT_${size}_${latestLoft.continuity}.obj`,loftToObj(latestLoft),"text/plain");
}catch(e){alert("Loft OBJ export blocked: "+e.message);}});
$("exportLoftStl").addEventListener("click",()=>{try{
  if(!latestLoft)throw loftError||new Error("loft unavailable");
  downloadText(`VELOXIS_K75_LOFT_${size}_${latestLoft.continuity}.stl`,loftToStl(latestLoft),"model/stl");
}catch(e){alert("Loft STL export blocked: "+e.message);}});
$("exportLoftJson").addEventListener("click",()=>{try{
  if(!latestLoft)throw loftError||new Error("loft unavailable");
  downloadText(`VELOXIS_K75_LOFT_${size}_${latestLoft.continuity}.json`,loftToJson(latestLoft,{
    configuration:baseline.configuration_id,
    size,
    selected_station:+$("station").value,
    status:"DEVELOPMENT_NOT_RELEASED"
  }),"application/json");
}catch(e){alert("Loft JSON export blocked: "+e.message);}});

document.querySelectorAll("[data-view]").forEach(btn=>btn.addEventListener("click",()=>viewer.setView(btn.dataset.view)));

function registerStepReference(fileName,r,{bundled=false}={}){
  stepLoaded=true;
  const priorMapping=engineeringSuite?.getState?.().verifiedMappings||null;
  stepReferenceMeta={...r,fileName,size:r.size||null,bundled};
  if(priorMapping?.cadGeometryFingerprint&&priorMapping.cadGeometryFingerprint!==r.geometryFingerprint){
    engineeringSuite?.invalidateTraceMappings?.("loaded STEP SHA-256 changed");
  }
  resultPayload=null;
  resultRegistry.clear();
  analysisStudio?.clear("UNSOLVED · CAD source changed; import matching solver data again.");
  const assessment=assessCadAuthority({
    manifest:cadAuthorityManifest,
    size,
    fileName,
    componentClasses:r.componentClasses||[],
    liveBaseline:isBaselineVariant(),
    geometryFingerprint:r.geometryFingerprint,
    developmentReferences:cadDevelopmentReferences.references||[]
  });
  if(assessment.canBePrimary){
    viewer.setReferenceMode("PRIMARY");
    markSolved(state,"cad",{
      file:fileName,
      size:r.size||size,
      meshCount:r.meshCount,
      componentClasses:r.componentClasses,
      axisConvention:r.axisConvention,
      alignment:r.alignment,
      cadAuthority:assessment,
      analysisOnly:false,
      at:new Date().toISOString()
    });
  }else if(assessment.canBeAnalysisReference){
    viewer.setReferenceMode("PRIMARY");
    markSolved(state,"cad",{
      file:fileName,
      size:r.size||size,
      meshCount:r.meshCount,
      componentClasses:r.componentClasses,
      axisConvention:r.axisConvention,
      alignment:r.alignment,
      cadAuthority:assessment,
      analysisOnly:true,
      geometryAudit:assessment.developmentReference?.geometryAudit||null,
      at:new Date().toISOString()
    });
  }else{
    viewer.setReferenceMode("GHOST");
    state.cad={...state.cad,status:"STALE",evidence:{
      reason:assessment.status,
      file:fileName,
      size:r.size||size,
      cadAuthority:assessment
    }};
  }
  updateVisualPreview();
  viewer.setView("SIDE");
  render();
}

$("stepFile").addEventListener("change",async e=>{
  const f=e.target.files?.[0];if(!f)return;
  try{
    const wheelRadius=derivedGeometry(inputs()).wheelRadius;
    const r=await viewer.loadStep(f,{wheelRadius,preview:latestPreview});
    registerStepReference(f.name,r);
  }catch(err){alert("STEP load failed: "+err.message);}
});

async function tryLoadBundledFrameset(){
  try{
    const wheelRadius=derivedGeometry(inputs()).wheelRadius;
    const r=await viewer.loadStepUrl(DEFAULT_STEP_ASSET,{wheelRadius,preview:latestPreview});
    registerStepReference(r.fileName,r,{bundled:true});
  }catch{
    renderPreviewBadge();
  }
}

$("resultFile").addEventListener("change",async e=>{
  const f=e.target.files?.[0];if(!f)return;
  if(state.cad.status!=="SOLVED"){
    $("resultStatus").className="warning";
    $("resultStatus").textContent="BLOCKED — CAD is stale. Regenerate/load matching CAD before applying a result field.";
    e.target.value="";return;
  }
  try{
    const payload=JSON.parse(await f.text());
    const {result,key}=applyResultPayload(payload,f.name,{store:true});
    $("resultStatus").className="ok";
    $("resultStatus").textContent=`${result.field.toUpperCase()} · ${payload.source.load_case} · mapped to ${result.applied} mesh(es); range ${result.min} … ${result.max}`;
    setAnalysisView("structure");
    render();
    document.querySelector(`.result-tile[data-result="${key}"]`)?.scrollIntoView({behavior:"smooth",block:"nearest"});
  }catch(err){
    $("resultStatus").className="warning";
    $("resultStatus").textContent="Result load blocked: "+err.message;
  }
});

$("resetField").addEventListener("click",()=>{
  viewer.resetMaterial();
  viewer.setResultMode(false);
  resultPayload=null;
  clearResultLegend();
  updateVisualPreview();
  viewer.setView("SIDE");
  $("resultStatus").className="warning";
  $("resultStatus").textContent=resultRegistry.size
    ?`Result display reset. ${resultRegistry.size} validated field(s) remain available in the analysis cards.`
    :"UNSOLVED — load solver/ply result data.";
  render();
});

$("bridgeHealth").addEventListener("click",async()=>{
  try{const b=new VayuBridge();$("bridgeOut").textContent=JSON.stringify(await b.health(),null,2);}
  catch(e){$("bridgeOut").textContent=e.message;}
});

$("bridgeRun").addEventListener("click",async()=>{
  const token=$("bridgeToken").value.trim();
  const b=new VayuBridge({token});
  const i=inputs();
  if(size!=="M"||!isBaselineVariant()){
    $("bridgeOut").textContent="BLOCKED — the installed Fusion v0.6.1 candidate/audit contract is documented for the controlled E-K75 Size-M geometry only. Other sizes, datum moves, tube-section edits and changed frame dimensions need an upgraded native CAD command. The preview remains a development model.";
    return;
  }
  const payload={
    configuration:"R539-EK75",size,
    parameters:{
      tyre_width_mm:i.tyre.inflatedWidth,tyre_height_mm:i.tyre.inflatedHeight,
      wheelbase_mm:i.wheelbase,chainstay_mm:i.chainstay,seatstay_mm:i.seatstay,
      bb_drop_mm:i.bbDrop,crank_length_mm:i.crankLength,fork_offset_mm:i.forkOffset,
      dt_ht_delta_x_mm:i.junctionDeltaX,dt_ht_delta_y_mm:i.junctionDeltaY,dt_ht_delta_z_mm:i.junctionDeltaZ,
      k75_station:i.station
    }
  };
  try{
    $("bridgeOut").textContent="Setting DEVELOP mode…";await b.setDevelopMode();
    $("bridgeOut").textContent="Sending current E-K75 variant to local CAD bridge…";
    const r=await b.runEk75Candidate(payload);
    state.cad={...state.cad,status:"STALE",evidence:{reason:"Fusion regenerated CAD; a matching audited STEP must be loaded",bridge:"run_r539_ek75_candidate",payload,response:r,at:new Date().toISOString()}};
    updateVisualPreview();render();
    $("bridgeOut").textContent="Checking regenerated CAD against the local development audit…";
    const audit=await b.auditEk75();
    const result=audit?.result||{};
    if(result.pass!==true||result.development_execution_pass!==true){
      throw new Error("CAD audit did not pass. Review the Fusion add-in audit and do not use this geometry as solved CAD.");
    }
    $("bridgeOut").textContent=JSON.stringify({generation:r,audit},null,2)+"\n\nDevelopment audit passed. Export and load the matching STEP before CAD can return to SOLVED.";
  }catch(e){
    $("bridgeOut").textContent="Bridge command failed: "+e.message+"\n\nThe cyan preview remains valid only as a visual design preview; exact B-rep regeneration did not complete.";
  }
});

function syncMemberSelection(id){
  const next=canonicalMemberId(id);
  if(FRAME_MEMBER_LIBRARY[activeFrameMember]){
    try{captureActiveMemberDraft({dirty:Boolean(memberDrafts[activeFrameMember]?.dirty)});}catch{}
  }
  activeFrameMember=FRAME_MEMBER_LIBRARY[next]?next:"DOWN_TUBE";
  loadMemberIntoEditor(activeFrameMember);
  document.querySelectorAll(".result-tile").forEach(tile=>tile.addEventListener("click",()=>{
    const slot=resultRegistry.get(tile.dataset.result);
    if(!slot)return;
    try{
      const {result}=applyResultPayload(slot.payload,slot.fileName,{store:false});
      $("resultStatus").className="ok";
      $("resultStatus").textContent=`${result.field.toUpperCase()} · ${slot.payload.source.load_case} · active stress/result map`;
      render();
    }catch(err){
      $("resultStatus").className="warning";
      $("resultStatus").textContent="Stored result blocked: "+err.message;
    }
  }));
  document.querySelectorAll(".member-tab").forEach(btn=>{
    btn.classList.toggle("active",canonicalMemberId(btn.dataset.member)===activeFrameMember);
  });
  viewer.highlightFrameMember(activeFrameMember,{notify:false});
}

function setAnalysisView(name){
  document.querySelectorAll(".analysis-tab").forEach(btn=>{
    btn.classList.toggle("active",btn.dataset.panel===name);
  });
  document.querySelectorAll("[data-analysis-view]").forEach(panel=>{
    const views=(panel.dataset.analysisView||"").split(/\s+/).filter(Boolean);
    panel.classList.toggle("analysis-view-hidden",!views.includes(name));
  });
}

function focusPanel(id){
  const el=document.getElementById(id);
  if(!el)return;
  el.scrollIntoView({behavior:"smooth",block:"nearest"});
  el.classList.remove("panel-focus");
  requestAnimationFrame(()=>el.classList.add("panel-focus"));
  setTimeout(()=>el.classList.remove("panel-focus"),900);
}

function activateStage(name,label){
  const stage=document.getElementById("dashboardStageName");
  if(stage)stage.textContent=label;
  const actions={
    design:()=>{setAnalysisView("structure");focusPanel("tubeDesigner");},
    geometry:()=>{setAnalysisView("structure");focusPanel("geometryPanel");},
    clearance:()=>{setAnalysisView("clearance");focusPanel("clearanceCard");},
    structure:()=>{setAnalysisView("structure");focusPanel("structurePanel");},
    laminate:()=>{setAnalysisView("laminate");focusPanel("compositesControlDeck");},
    manufacturing:()=>{setAnalysisView("structure");focusPanel("manufacturingEvidencePanel");},
    validation:()=>{setAnalysisView("validation");focusPanel("validationPanel");}
  };
  actions[name]?.();
}

function setupDashboardShell(){
  document.querySelectorAll(".stage-tab").forEach(btn=>{
    btn.addEventListener("click",()=>{
      document.querySelectorAll(".stage-tab").forEach(x=>x.classList.remove("active"));
      btn.classList.add("active");
      const label=btn.textContent.replace(/^\s*\d+\.\s*/,"").trim();
      activateStage(btn.dataset.stage,label);
    });
  });
  document.querySelectorAll(".analysis-tab").forEach(btn=>{
    btn.addEventListener("click",()=>setAnalysisView(btn.dataset.panel));
  });
  const openCompositeDetail=(detailId,targetId=detailId)=>{
    setAnalysisView("laminate");
    const details=$(detailId);if(details)details.open=true;
    focusPanel(targetId);
  };
  $("compositesPlyBookBtn")?.addEventListener("click",()=>openCompositeDetail("compositesPlyDetails","suitePlyRows"));
  $("compositesMaterialsBtn")?.addEventListener("click",()=>openCompositeDetail("compositesPlyDetails","suiteMaterialQualification"));
  $("compositesCltBtn")?.addEventListener("click",()=>openCompositeDetail("compositesPlyDetails","suiteLaminateAnalysis"));
  $("compositesTraceBtn")?.addEventListener("click",()=>openCompositeDetail("compositesPlyDetails","suiteTraceSummary"));
  $("compositesLayupBtn")?.addEventListener("click",()=>openCompositeDetail("compositesManufacturingDetails","suiteLayupRows"));
  document.querySelectorAll("[data-quick-size]").forEach(btn=>btn.addEventListener("click",()=>loadSize(btn.dataset.quickSize)));
  document.querySelectorAll("[data-quick-tyre]").forEach(btn=>btn.addEventListener("click",()=>{
    const value=Number(btn.dataset.quickTyre);
    $("tyreW").value=value;
    $("tyreH").value=value;
    geometryChanged("tyre quick select "+value);
    syncQuickChoices();
  }));
  $("dashboardRunFea")?.addEventListener("click",()=>{
    const selected=$("dashboardLoadCase")?.value||"Selected load case";
    setAnalysisView("structure");
    focusPanel("engineeringSuitePanel");
    const out=$("suiteSimOut");
    if(out)out.textContent=`${selected} selected. Prepare/run through the governed Simcenter bridge; no synthetic solver result will be generated.`;
  });
  document.querySelectorAll(".member-tab").forEach(btn=>{
    btn.addEventListener("click",()=>{
      syncMemberSelection(btn.dataset.member);
      render();
    });
  });
  document.querySelectorAll("[data-menu]").forEach(btn=>{
    btn.addEventListener("click",()=>{
      const action=btn.dataset.menu;
      if(action==="file")$("stepFile").click();
      else if(action==="view")viewer.setView("ISO");
      else if(action==="tools")focusPanel("tubeDesigner");
      else if(action==="settings")focusPanel("geometryPanel");
      else if(action==="help"){
        $("selection").textContent=
          "WORKBENCH HELP\n"+
          "1. Geometry controls regenerate the live VAEA surface model.\n"+
          "2. Load STEP overlays exact CAD reference geometry.\n"+
          "3. Load result JSON only after matching CAD is solved.\n"+
          "4. Stage and analysis tabs switch/focus real engineering panels.";
        focusPanel("selectionPanel");
      }
    });
  });
  $("criterion").addEventListener("change",()=>{
    const selected=$("criterion").selectedOptions[0]?.textContent||$("criterion").value;
    $("resultStatus").className="warning";
    $("resultStatus").textContent=resultPayload
      ?`Criterion changed to ${selected}. Load a validated matching failure-result field to evaluate this criterion.`
      :`${selected} selected — UNSOLVED until validated ply/solver result data is loaded.`;
    render();
  });
  setAnalysisView("structure");
}

engineeringSuite=initEngineeringSuite({
  viewer,
  getPreview:()=>latestPreview,
  getInputs:inputs,
  getState:()=>state,
  getRevision:()=>authorityRevision,
  getConfigurationId:()=>baseline.configuration_id,
  getCadMeta:()=>stepReferenceMeta,
  onHighlightMapping:(row,mode)=>{
    if(!row||mode==="CLEAR"){viewer.clearMappingHighlight();return;}
    if(state.cad.status!=="SOLVED"){
      $("selection").textContent="MAPPING HIGHLIGHT BLOCKED\nMatching controlled STEP is not current.";
      return;
    }
    viewer.setResultMode(false);
    viewer.setReferenceMode("PRIMARY");
    const result=mode==="FEA"
      ?viewer.highlightFeaElementTargets(row.feaElementTargets,{label:`${row.patchId} · ${row.feaSet}`})
      :viewer.highlightStepTargets(row.stepTargets,{label:`${row.patchId} · ${row.cadFaceSet}`});
    $("selection").textContent=`${mode} MAPPING · ${row.patchId}\n${mode==="FEA"?row.feaSet:row.cadFaceSet}\nOVERLAYS: ${result.applied}\n\nOnly verified mapping targets are shown.`;
    viewer.setView("SIDE");
  },
  onValidatedFeaResult:(payload,label)=>{
    markSolved(state,"fea",{source:label||"validated FEA result",at:new Date().toISOString()});
    if(payload?.field&&payload?.source&&Array.isArray(payload?.meshes)){
      try{applyResultPayload(payload,label||"validated FEA result",{store:true});}catch{}
    }
    render();
  }
});
analysisStudio=initAnalysisStudio({
  getSource:()=>({configuration:baseline.configuration_id,size,cadFile:stepReferenceMeta?.fileName||null,cadSha256:stepReferenceMeta?.geometryFingerprint||null}),
  getSuiteState:()=>engineeringSuite?.getState?.(),
  getCadStatus:()=>state.cad.status,
  onRecordEvidence:async record=>engineeringSuite?.recordAnalysisEvidence?.(record)
});
plyArchitectureStudio=initPlyArchitectureStudio({
  getSuiteState:()=>engineeringSuite?.getState?.(),
  getRevision:()=>authorityRevision,
  getConfigurationId:()=>baseline.configuration_id
});
setupDashboardShell();
seedControls();
updateVisualPreview();
viewer.setView("SIDE");
render();
tryLoadBundledFrameset();
