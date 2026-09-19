import "./style.css";
import baseline from "../config/ek75-baseline.json";
import {createState,invalidateFrom,markSolved} from "./engines/state.js";
import {derivedGeometry,k75SectionAt} from "./engines/geometry.js";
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
    station:+$("station").value
  };
}

function approx(a,b,tol=.001){return Math.abs(Number(a)-Number(b))<=tol;}

function isBaselineVariant(){
  const i=inputs(),g=currentSize();
  return approx(i.wheelbase,g.wheelbase_reference,.05)
    && approx(i.chainstay,g.cs,.05)
    && approx(i.bbDrop,g.bb_drop,.05)
    && approx(i.crankLength,g.crank,.05)
    && approx(i.forkOffset,g.fork_offset,.05)
    && approx(i.junctionDeltaX,0)
    && approx(i.junctionDeltaY,0)
    && approx(i.junctionDeltaZ,0);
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

function renderKamm(){
  const ctx=$("kammCanvas").getContext("2d"),s=+$("station").value,k=k75SectionAt(baseline,s);
  $("junctionXo").value=(+$("junctionX").value).toFixed(1)+" mm";
  $("junctionYo").value=(+$("junctionY").value).toFixed(1)+" mm";
  $("junctionZo").value=(+$("junctionZ").value).toFixed(1)+" mm";
  $("stationO").value=Math.round(s*100)+"%";
  ctx.clearRect(0,0,360,220);
  ctx.save();
  ctx.translate(38,110);
  const scale=3.2,pc=baseline.k75.parent_chord_mm*scale,pt=k.thickness*scale,L=k.length*scale;
  ctx.strokeStyle="#526578";ctx.setLineDash([5,5]);ctx.beginPath();ctx.ellipse(pc/2,0,pc/2,pt/2,0,0,Math.PI*2);ctx.stroke();
  ctx.setLineDash([]);ctx.strokeStyle="#5ad4ff";ctx.lineWidth=2.5;ctx.beginPath();
  const xCut=Math.min(L,pc);
  for(let x=0;x<=xCut;x+=2){
    const xn=(x-pc/2)/(pc/2),y=(pt/2)*Math.sqrt(Math.max(0,1-xn*xn));
    if(x===0)ctx.moveTo(x,-y);else ctx.lineTo(x,-y);
  }
  for(let x=xCut;x>=0;x-=2){
    const xn=(x-pc/2)/(pc/2),y=(pt/2)*Math.sqrt(Math.max(0,1-xn*xn));
    ctx.lineTo(x,y);
  }
  ctx.closePath();ctx.stroke();ctx.strokeStyle="#ffcc66";ctx.beginPath();ctx.moveTo(xCut,-pt/2);ctx.lineTo(xCut,pt/2);ctx.stroke();ctx.restore();
  $("kammStats").textContent=`station ${(s*100).toFixed(0)}% | envelope ${k.length.toFixed(1)} × ${k.thickness.toFixed(1)} mm | λ ${k.lambda.toFixed(2)} | local wheel relief ${k.relief.toFixed(2)} mm\nparent chord ${baseline.k75.parent_chord_mm.toFixed(3)} mm | tail ${baseline.k75.tail_mm.toFixed(2)} mm`;
}

function renderTrace(){
  const i=inputs();
  $("trace").textContent=`BASELINE: ${baseline.configuration_id}\nAXES: X fore/aft · Y transverse · Z up\nDT/HT shifted E-K75 junction = datum zero\nCURRENT: ΔX ${i.junctionDeltaX.toFixed(1)} / ΔY ${i.junctionDeltaY.toFixed(1)} / ΔZ ${i.junctionDeltaZ.toFixed(1)} mm\nVISUAL: cyan = live preview; grey = STEP reference\nRESULT FIELD: ${resultPayload?.field||"UNSOLVED"}`;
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
["tyreW","tyreH","wheelbase","chainstay","seatstay","bbDrop","crank","offset","junctionX","junctionY","junctionZ","station"].forEach(id=>{
  $(id).addEventListener("input",()=>geometryChanged(id+" changed"));
});

$("resetEk75").addEventListener("click",()=>loadSize(size));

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
