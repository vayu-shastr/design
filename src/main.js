import "./style.css";
import baseline from "../config/ek75-baseline.json";
import {createState,invalidateFrom,markSolved} from "./engines/state.js";
import {derivedGeometry,k75SectionAt} from "./engines/geometry.js";
import {StepViewer} from "./viewer/step-viewer.js";
import {VayuBridge} from "./integrations/bridge-client.js";

const $=id=>document.getElementById(id);
const state=createState();
const viewer=new StepViewer($("viewport"));
let size="M";
let resultPayload=null;

function currentSize(){return baseline.sizes[size];}
function seedControls(){
  $("size").innerHTML=Object.keys(baseline.sizes).map(s=>`<option>${s}</option>`).join(""); $("size").value=size;
  loadSize(size);
}
function loadSize(s){
  size=s;const g=currentSize();
  $("tyreW").value=35;$("tyreH").value=35;$("wheelbase").value=g.wheelbase_reference;
  $("chainstay").value=g.cs;$("seatstay").value=500;$("bbDrop").value=g.bb_drop;$("crank").value=g.crank;$("offset").value=g.fork_offset;
  geometryChanged("size changed");
}
function inputs(){
  return {
    tyre:{bsd:622,inflatedHeight:+$("tyreH").value,inflatedWidth:+$("tyreW").value},
    wheelbase:+$("wheelbase").value,chainstay:+$("chainstay").value,seatstay:+$("seatstay").value,
    bbDrop:+$("bbDrop").value,crankLength:+$("crank").value,pedalThickness:0,
    forkOffset:+$("offset").value,headAngleDeg:currentSize().ha,
    junctionDeltaX:+$("junctionX").value,junctionDeltaY:+$("junctionY").value,station:+$("station").value
  };
}
function geometryChanged(reason="geometry edited"){invalidateFrom(state,"geometry",reason);render();}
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
    <article><b>DT/HT datum</b><strong>E-K75 + Δ</strong><small>ΔX ${i.junctionDeltaX.toFixed(1)} · ΔY ${i.junctionDeltaY.toFixed(1)} mm</small></article>`;
}
function renderKamm(){
  const ctx=$("kammCanvas").getContext("2d"),s=+$("station").value,k=k75SectionAt(baseline,s);
  $("junctionXo").value=(+$("junctionX").value).toFixed(1)+" mm";$("junctionYo").value=(+$("junctionY").value).toFixed(1)+" mm";$("stationO").value=Math.round(s*100)+"%";
  ctx.clearRect(0,0,360,220);ctx.save();ctx.translate(38,110);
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
  $("trace").textContent=`BASELINE: ${baseline.configuration_id}\nDT/HT shifted junction datum: +${baseline.dt_ht_junction.baseline_definition_mm.toFixed(1)} mm internal definition\nUI ΔX/ΔY = 0 means exact E-K75 datum.\nVEDM formal authority is not silently rewritten by this app.\nResult field: ${resultPayload?.field||"UNSOLVED"}`;
}
function render(){renderState();renderMetrics();renderKamm();renderTrace();}

$("size").addEventListener("change",e=>loadSize(e.target.value));
["tyreW","tyreH","wheelbase","chainstay","seatstay","bbDrop","crank","offset","junctionX","junctionY","station"].forEach(id=>$(id).addEventListener("input",()=>geometryChanged(id+" changed")));

$("stepFile").addEventListener("change",async e=>{
  const f=e.target.files?.[0];if(!f)return;
  try{const r=await viewer.loadStep(f);markSolved(state,"cad",{file:f.name,meshCount:r.meshCount,at:new Date().toISOString()});render();}
  catch(err){alert("STEP load failed: "+err.message);}
});
$("resultFile").addEventListener("change",async e=>{
  const f=e.target.files?.[0];if(!f)return;
  try{
    resultPayload=JSON.parse(await f.text());
    const r=viewer.applyScalarField(resultPayload);
    markSolved(state,"failure",{file:f.name,field:r.field,min:r.min,max:r.max});
    $("resultStatus").className="ok";$("resultStatus").textContent=`${r.field.toUpperCase()} mapped to ${r.applied} mesh(es); range ${r.min} … ${r.max}`;render();
  }catch(err){$("resultStatus").className="warning";$("resultStatus").textContent="Result load blocked: "+err.message;}
});
$("resetField").addEventListener("click",()=>{viewer.resetMaterial();resultPayload=null;$("resultStatus").className="warning";$("resultStatus").textContent="UNSOLVED — load solver/ply result data.";render();});
$("bridgeHealth").addEventListener("click",async()=>{
  try{const b=new VayuBridge();$("bridgeOut").textContent=JSON.stringify(await b.health(),null,2);}catch(e){$("bridgeOut").textContent=e.message;}
});
$("bridgeRun").addEventListener("click",async()=>{
  const token=$("bridgeToken").value.trim(); if(!token){$("bridgeOut").textContent="Bridge token required.";return;}
  const b=new VayuBridge({token});
  try{
    $("bridgeOut").textContent="Setting DEVELOP mode…";await b.setDevelopMode();
    $("bridgeOut").textContent="Running controlled E-K75 baseline regeneration…";const r=await b.runEk75Candidate();
    $("bridgeOut").textContent=JSON.stringify(r,null,2);markSolved(state,"cad",{bridge:"run_r539_ek75_candidate",response:r,at:new Date().toISOString()});render();
  }catch(e){$("bridgeOut").textContent="Bridge command failed: "+e.message;}
});
seedControls();render();
