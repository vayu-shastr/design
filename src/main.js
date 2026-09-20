import "./style.css";
import baseline from "../config/ek75-baseline.json";
import {createState,invalidateFrom,markSolved} from "./engines/state.js";
import {derivedGeometry,k75SectionAt} from "./engines/geometry.js";
import {buildKammTailProfile,kammProfileToCsv,kammProfileToDxf,kammProfileToJson} from "./engines/kammtail.js";
import {computePreviewGeometry} from "./engines/preview-geometry.js";
import {StepViewer} from "./viewer/step-viewer.js";
import {VayuBridge} from "./integrations/bridge-client.js";

const $=id=>document.getElementById(id);
const state=createState();
let size="M";
let resultPayload=null;
let stepLoaded=false;

const viewer=new StepViewer($("viewport"),{
  onSelect:sel=>{
    $("selection").textContent=`NAME: ${sel.name}\nSOURCE: ${sel.kind}\nMESH INDEX: ${sel.meshIndex??"n/a"}\n\nClick another component to change selection.`;
  }
});

function currentSize(){return baseline.sizes[size];}

function seedControls(){
  $("size").innerHTML=Object.keys(baseline.sizes).map(s=>`<option>${s}</option>`).join("");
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
  $("bbDrop").value=g.bb_drop;
  $("crank").value=g.crank;
  $("offset").value=g.fork_offset;
  $("junctionX").value=0;
  $("junctionY").value=0;
  $("junctionZ").value=0;
  seedKammFromStation({resetLambda:true});
  geometryChanged("size/baseline reset");
}

function inputs(){
  return {
    tyre:{bsd:622,inflatedHeight:+$("tyreH").value,inflatedWidth:+$("tyreW").value},
    wheelbase:+$("wheelbase").value,
    chainstay:+$("chainstay").value,
    seatstay:+$("seatstay").value,
    bbDrop:+$("bbDrop").value,
    crankLength:+$("crank").value,
    pedalThickness:0,
    forkOffset:+$("offset").value,
    headAngleDeg:currentSize().ha,
    junctionDeltaX:+$("junctionX").value,
    junctionDeltaY:+$("junctionY").value,
    junctionDeltaZ:+$("junctionZ").value,
    station:+$("station").value,
    kamm:{
      retainedChord:+$("kammChord").value,
      maxThickness:+$("kammThickness").value,
      lambda:+$("kammLambda").value
    }
  };
}

function approx(a,b,tol=.001){return Math.abs(Number(a)-Number(b))<=tol;}

function isKammBaselineForStation(i=inputs()){
  const k=k75SectionAt(baseline,i.station);
  return approx(i.kamm.retainedChord,k.length,.05)
    && approx(i.kamm.maxThickness,k.thickness,.05)
    && approx(i.kamm.lambda,baseline.k75.lambda,.0005);
}

function isBaselineVariant(){
  const i=inputs(),g=currentSize();
  return approx(i.wheelbase,g.wheelbase_reference,.05)
    && approx(i.chainstay,g.cs,.05)
    && approx(i.bbDrop,g.bb_drop,.05)
    && approx(i.crankLength,g.crank,.05)
    && approx(i.forkOffset,g.fork_offset,.05)
    && approx(i.junctionDeltaX,0)
    && approx(i.junctionDeltaY,0)
    && approx(i.junctionDeltaZ,0)
    && isKammBaselineForStation(i);
}

function updateVisualPreview(){
  const i=inputs();
  const preview=computePreviewGeometry({size:currentSize(),inputs:i});
  viewer.updatePreview(preview,{
    dirty:state.cad.status!=="SOLVED",
    tyreHeight:i.tyre.inflatedHeight,
    tyreWidth:i.tyre.inflatedWidth
  });
}

function geometryChanged(reason="geometry edited"){
  invalidateFrom(state,"geometry",reason);
  resultPayload=null;
  $("resultStatus").className="warning";
  $("resultStatus").textContent="STALE / UNSOLVED — geometry changed; regenerate/re-solve before loading engineering results.";
  updateVisualPreview();
  render();
}

function renderState(){
  $("stateStrip").innerHTML=Object.entries(state).map(([k,v])=>`<span class="state ${v.status.toLowerCase()}">${k.toUpperCase()} · ${v.status}</span>`).join("");
}

function renderMetrics(){
  const i=inputs(),d=derivedGeometry(i),g=currentSize();
  $("metrics").innerHTML=`
    <article><b>Size</b><strong>${size}</strong><small>Stack ${g.stack} · Reach ${g.reach}</small></article>
    <article><b>Trail</b><strong>${d.trail.toFixed(1)} mm</strong><small>HA ${g.ha}° · offset ${i.forkOffset} mm</small></article>
    <article><b>Wheelbase</b><strong>${i.wheelbase.toFixed(1)} mm</strong><small>Front centre ${d.frontCentre.toFixed(1)} mm</small></article>
    <article><b>BB height</b><strong>${d.bbHeight.toFixed(1)} mm</strong><small>BB drop ${i.bbDrop} mm</small></article>
    <article><b>Crank ground clr.</b><strong>${d.crankGroundClearance.toFixed(1)} mm</strong><small>Crank ${i.crankLength} mm</small></article>
    <article><b>DT/HT datum</b><strong>E-K75 + Δ</strong><small>ΔX ${i.junctionDeltaX.toFixed(1)} · ΔY ${i.junctionDeltaY.toFixed(1)} · ΔZ ${i.junctionDeltaZ.toFixed(1)} mm</small></article>`;
}

function seedKammFromStation({resetLambda=false}={}){
  const k=k75SectionAt(baseline,+$("station").value);
  $("kammChord").value=k.length.toFixed(2);
  $("kammThickness").value=k.thickness.toFixed(2);
  if(resetLambda)$("kammLambda").value=baseline.k75.lambda.toFixed(2);
}

function currentKammProfile(){
  const i=inputs();
  return buildKammTailProfile({
    retainedChord:i.kamm.retainedChord,
    maxThickness:i.kamm.maxThickness,
    lambda:i.kamm.lambda,
    samples:120
  });
}

function drawProfile(ctx,profile,{stroke="#5ad4ff",dash=[],lineWidth=2,fill=null,parentChord=profile.parentChord,maxThickness=profile.computedMaxThickness}={}){
  const w=ctx.canvas.width,h=ctx.canvas.height,padX=24,padY=24;
  const scale=Math.min((w-padX*2)/Math.max(parentChord,1),(h-padY*2)/Math.max(maxThickness*1.45,1));
  const ox=padX,oy=h/2;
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

function renderKamm(){
  $("junctionXo").value=(+$("junctionX").value).toFixed(1)+" mm";
  $("junctionYo").value=(+$("junctionY").value).toFixed(1)+" mm";
  $("junctionZo").value=(+$("junctionZ").value).toFixed(1)+" mm";
  const station=+$("station").value;
  $("stationO").value=Math.round(station*100)+"%";
  const ctx=$("kammCanvas").getContext("2d");
  ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);

  try{
    const p=currentKammProfile();
    const parent=buildKammTailProfile({
      retainedChord:p.parentChord,
      maxThickness:p.maxThicknessInput,
      lambda:1,
      samples:160
    });
    ctx.save();
    ctx.strokeStyle="#243746";
    ctx.lineWidth=1;
    ctx.beginPath();
    ctx.moveTo(18,ctx.canvas.height/2);
    ctx.lineTo(ctx.canvas.width-18,ctx.canvas.height/2);
    ctx.stroke();
    ctx.restore();

    const map=drawProfile(ctx,parent,{stroke:"#526578",dash:[5,5],lineWidth:1.2,parentChord:p.parentChord,maxThickness:parent.computedMaxThickness});
    drawProfile(ctx,p,{stroke:"#5ad4ff",lineWidth:2.4,fill:"rgba(90,212,255,.08)",parentChord:p.parentChord,maxThickness:parent.computedMaxThickness});
    const tailHalf=p.tailThickness/2;
    ctx.save();
    ctx.strokeStyle="#ffcc66";
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.moveTo(map.ox+p.retainedChord*map.scale,map.oy-tailHalf*map.scale);
    ctx.lineTo(map.ox+p.retainedChord*map.scale,map.oy+tailHalf*map.scale);
    ctx.stroke();
    ctx.restore();

    const k=k75SectionAt(baseline,station);
    $("kammStats").textContent=
      `station ${(station*100).toFixed(0)}% | authority envelope ${k.length.toFixed(1)} × ${k.thickness.toFixed(1)} mm | relief ${k.relief.toFixed(2)} mm\n`+
      `designer retained ${p.retainedChord.toFixed(2)} × ${p.maxThicknessInput.toFixed(2)} mm | parent chord ${p.parentChord.toFixed(3)} mm | λ ${p.lambda.toFixed(3)}\n`+
      `t/c ${(p.thicknessRatio*100).toFixed(2)}% | tail ${p.tailThickness.toFixed(2)} mm | tail/t ${(p.tailThicknessRatio*100).toFixed(1)}%\n`+
      `section area ${p.area.toFixed(1)} mm² | perimeter ${p.perimeter.toFixed(1)} mm | centroid X ${p.centroid.x.toFixed(2)} mm\n`+
      `controlled K75 station match: ${isKammBaselineForStation()?"YES":"NO — DEVELOPMENT OVERRIDE"}`;
  }catch(err){
    $("kammStats").textContent="PROFILE INVALID — "+err.message;
  }
}

function downloadText(filename,content,type="text/plain"){
  const blob=new Blob([content],{type});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),0);
}

function kammExportMeta(){
  return {
    configuration:baseline.configuration_id,
    size,
    station:+$("station").value,
    status:"DEVELOPMENT_NOT_RELEASED",
    authority_match:isKammBaselineForStation()
  };
}

function renderTrace(){
  const i=inputs();
  $("trace").textContent=`BASELINE: ${baseline.configuration_id}\nAXES: X fore/aft · Y transverse · Z up\nDT/HT shifted E-K75 junction = datum zero\nCURRENT: ΔX ${i.junctionDeltaX.toFixed(1)} / ΔY ${i.junctionDeltaY.toFixed(1)} / ΔZ ${i.junctionDeltaZ.toFixed(1)} mm\nKAMM: ${i.kamm.retainedChord.toFixed(2)} × ${i.kamm.maxThickness.toFixed(2)} mm · λ ${i.kamm.lambda.toFixed(3)} · ${isKammBaselineForStation(i)?"CONTROLLED STATION MATCH":"DEVELOPMENT OVERRIDE"}\nVISUAL: cyan = live preview; grey = STEP reference\nRESULT FIELD: ${resultPayload?.field||"UNSOLVED"}`;
}

function renderPreviewBadge(){
  const b=$("previewBadge");
  if(!stepLoaded){b.textContent="LIVE PREVIEW · NO STEP";b.className="preview-badge";}
  else if(state.cad.status==="SOLVED"){b.textContent="STEP REFERENCE + LIVE PREVIEW";b.className="preview-badge solved";}
  else{b.textContent="LIVE PREVIEW · CAD STALE";b.className="preview-badge stale";}
}

function render(){
  renderState();
  renderMetrics();
  renderKamm();
  renderTrace();
  renderPreviewBadge();
}

$("size").addEventListener("change",e=>loadSize(e.target.value));
["tyreW","tyreH","wheelbase","chainstay","seatstay","bbDrop","crank","offset","junctionX","junctionY","junctionZ","station","kammChord","kammThickness","kammLambda"].forEach(id=>{
  $(id).addEventListener("input",()=>geometryChanged(id+" changed"));
});

$("resetEk75").addEventListener("click",()=>loadSize(size));

$("kammFromStation").addEventListener("click",()=>{
  seedKammFromStation({resetLambda:false});
  geometryChanged("Kamm designer loaded current station envelope");
});

$("kammReset").addEventListener("click",()=>{
  seedKammFromStation({resetLambda:true});
  geometryChanged("Kamm designer reset to controlled K75 station");
});

$("exportKammDxf").addEventListener("click",()=>{
  try{
    const p=currentKammProfile();
    downloadText(`VELOXIS_KAMM_${size}_S${Math.round(inputs().station*100)}.dxf`,kammProfileToDxf(p),"application/dxf");
  }catch(e){alert("Kamm export blocked: "+e.message);}
});

$("exportKammCsv").addEventListener("click",()=>{
  try{
    const p=currentKammProfile();
    downloadText(`VELOXIS_KAMM_${size}_S${Math.round(inputs().station*100)}.csv`,kammProfileToCsv(p),"text/csv");
  }catch(e){alert("Kamm export blocked: "+e.message);}
});

$("exportKammJson").addEventListener("click",()=>{
  try{
    const p=currentKammProfile();
    downloadText(`VELOXIS_KAMM_${size}_S${Math.round(inputs().station*100)}.json`,kammProfileToJson(p,kammExportMeta()),"application/json");
  }catch(e){alert("Kamm export blocked: "+e.message);}
});

document.querySelectorAll("[data-view]").forEach(btn=>btn.addEventListener("click",()=>viewer.setView(btn.dataset.view)));

$("stepFile").addEventListener("change",async e=>{
  const f=e.target.files?.[0];if(!f)return;
  try{
    const wheelRadius=derivedGeometry(inputs()).wheelRadius;
    const r=await viewer.loadStep(f,{wheelRadius});
    stepLoaded=true;
    const looksLikeEk75=/((r.?539)|(5.?3.?9))/i.test(f.name)&&/(e.?k75|ek75)/i.test(f.name);
    if(isBaselineVariant()&&looksLikeEk75)markSolved(state,"cad",{file:f.name,meshCount:r.meshCount,axisConvention:r.axisConvention,at:new Date().toISOString()});
    else state.cad={...state.cad,status:"STALE",evidence:{reason:looksLikeEk75?"STEP loaded while controls differ from E-K75 baseline":"STEP filename not identified as E-K75 Rev 5.3.9 reference",file:f.name}};
    updateVisualPreview();
    viewer.setView("SIDE");
    render();
  }catch(err){alert("STEP load failed: "+err.message);}
});

$("resultFile").addEventListener("change",async e=>{
  const f=e.target.files?.[0];if(!f)return;
  if(state.cad.status!=="SOLVED"){
    $("resultStatus").className="warning";
    $("resultStatus").textContent="BLOCKED — CAD is stale. Regenerate/load matching CAD before applying a result field.";
    e.target.value="";
    return;
  }
  try{
    resultPayload=JSON.parse(await f.text());
    const r=viewer.applyScalarField(resultPayload);
    markSolved(state,"failure",{file:f.name,field:r.field,min:r.min,max:r.max});
    $("resultStatus").className="ok";
    $("resultStatus").textContent=`${r.field.toUpperCase()} mapped to ${r.applied} mesh(es); range ${r.min} … ${r.max}`;
    render();
  }catch(err){
    $("resultStatus").className="warning";
    $("resultStatus").textContent="Result load blocked: "+err.message;
  }
});

$("resetField").addEventListener("click",()=>{
  viewer.resetMaterial();
  resultPayload=null;
  $("resultStatus").className="warning";
  $("resultStatus").textContent="UNSOLVED — load solver/ply result data.";
  render();
});

$("bridgeHealth").addEventListener("click",async()=>{
  try{
    const b=new VayuBridge();
    $("bridgeOut").textContent=JSON.stringify(await b.health(),null,2);
  }catch(e){$("bridgeOut").textContent=e.message;}
});

$("bridgeRun").addEventListener("click",async()=>{
  const token=$("bridgeToken").value.trim();
  if(!token){$("bridgeOut").textContent="Bridge token required.";return;}
  const b=new VayuBridge({token});
  const i=inputs();
  if(!isKammBaselineForStation(i)){
    $("bridgeOut").textContent="BLOCKED — custom Kamm-tail section is a development override. The current CAD bridge regenerates the controlled K75 station profile only. Export DXF/CSV/JSON for CAD development or reset the section to the controlled station before regeneration.";
    return;
  }
  const payload={
    configuration:"R539-EK75",
    size,
    parameters:{
      tyre_width_mm:i.tyre.inflatedWidth,
      tyre_height_mm:i.tyre.inflatedHeight,
      wheelbase_mm:i.wheelbase,
      chainstay_mm:i.chainstay,
      seatstay_mm:i.seatstay,
      bb_drop_mm:i.bbDrop,
      crank_length_mm:i.crankLength,
      fork_offset_mm:i.forkOffset,
      dt_ht_delta_x_mm:i.junctionDeltaX,
      dt_ht_delta_y_mm:i.junctionDeltaY,
      dt_ht_delta_z_mm:i.junctionDeltaZ,
      k75_station:i.station
    }
  };
  try{
    $("bridgeOut").textContent="Setting DEVELOP mode…";
    await b.setDevelopMode();
    $("bridgeOut").textContent="Sending current E-K75 variant to local CAD bridge…";
    const r=await b.runEk75Candidate(payload);
    $("bridgeOut").textContent=JSON.stringify(r,null,2)+"\n\nCAD regeneration command completed. Load the regenerated STEP into the viewer before CAD can return to SOLVED.";
    state.cad={...state.cad,status:"STALE",evidence:{reason:"Regenerated CAD must be loaded and matched to the current controls",bridge:"run_r539_ek75_candidate",payload,response:r,at:new Date().toISOString()}};
    updateVisualPreview();
    render();
  }catch(e){
    $("bridgeOut").textContent="Bridge command failed: "+e.message+"\n\nThe cyan preview remains valid only as a visual design preview; exact B-rep regeneration did not complete.";
  }
});

seedControls();
updateVisualPreview();
viewer.setView("SIDE");
render();
