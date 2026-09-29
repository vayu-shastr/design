import {buildPlyArchitecture,comparePlyArchitectures,normalizePlyBookPayload} from "./engines/ply-architecture.js";

const $=id=>document.getElementById(id);
const angleLabel=a=>Number(a)>0?`+${Number(a)}°`:`${Number(a)}°`;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function download(name,body,type="application/json"){
  const blob=new Blob([body],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),0);
}
function layerClass(angle){
  const a=Number(angle);
  if(a===0)return "angle-0";
  if(a===45)return "angle-p45";
  if(a===-45)return "angle-m45";
  if(Math.abs(a)===90)return "angle-90";
  return "angle-other";
}
function statusClass(status){return status==="VERIFIED_OML_TO_IML"?"suite-ok":"suite-warn";}

export function initPlyArchitectureStudio({getSuiteState,getRevision,getConfigurationId}){
  let selectedPatchId=null;
  let referenceArchitecture=null;

  function currentArchitecture(){
    const suite=getSuiteState?.()||{};
    const book=suite.plyBook||{schema:"VYNDI_PLY_BOOK_V1",configurationId:getConfigurationId?.()||"UNSET",revision:getRevision?.()||"UNSPECIFIED",status:"DEVELOPMENT",plies:[]};
    return buildPlyArchitecture(book,{patchAreas:suite.patchAreas||{},materialDensity:suite.materialDensity||{}});
  }

  function renderPatchList(architecture){
    const host=$("plyArchitecturePatchList");if(!host)return;
    if(!architecture.patches.length){
      host.innerHTML='<div class="ply-arch-empty">No controlled ply rows exist yet. Add or import plies in Integrated Engineering Suite → Ply Book.</div>';
      return;
    }
    host.innerHTML=architecture.patches.map(p=>{
      const verified=["LEFT","RIGHT"].filter(side=>p.stacks?.[side]?.orderStatus==="VERIFIED_OML_TO_IML").length;
      return `<button type="button" class="ply-arch-patch ${p.patchId===selectedPatchId?"active":""}" data-ply-arch-patch="${esc(p.patchId)}">
        <span><b>${esc(p.patchId)}</b><small>${p.layers.length} recorded plies · ${p.nominalThicknessMm.toFixed(3)} mm</small></span>
        <em>${Object.entries(p.orientationCounts).map(([a,n])=>`${angleLabel(a)}×${n}`).join(" · ")} · order verified ${verified}/2 sides</em>
      </button>`;
    }).join("");
    host.querySelectorAll("[data-ply-arch-patch]").forEach(btn=>btn.addEventListener("click",()=>{selectedPatchId=btn.dataset.plyArchPatch;render();}));
  }

  function stackMarkup(stack){
    if(!stack?.layers?.length)return '<div class="ply-arch-empty">No plies apply to this side.</div>';
    return `
      <div class="ply-side-status"><b>${stack.side}</b><span class="${statusClass(stack.orderStatus)}">${stack.orderStatus}</span></div>
      <div class="ply-order-reason">${esc(stack.orderReason)}</div>
      <div class="ply-stack-face horizontal">OML</div>
      <div class="ply-stack-layers">${stack.layers.map((l,i)=>`
        <div class="ply-stack-layer ${layerClass(l.orientationDeg)}" title="${esc(l.layerId)} · order ${l.layupOrder??"?"} · ${angleLabel(l.orientationDeg)} · ${esc(l.materialId)}">
          <span>#${l.layupOrder??"?"}.${l.sequenceWithinPly}</span><b>${angleLabel(l.orientationDeg)}</b><small>${esc(l.sourcePlyId)} · ${l.thicknessMm.toFixed(3)} mm · ${esc(l.surface)}</small>
        </div>`).join("")}</div>
      <div class="ply-stack-face horizontal">IML</div>`;
  }

  function renderStack(patch){
    const stack=$("plyArchitectureStack"),meta=$("plyArchitecturePatchMeta"),rows=$("plyArchitectureRows");
    if(!stack||!meta||!rows)return;
    if(!patch){
      stack.innerHTML='<div class="ply-arch-empty">Select a patch to inspect recorded laminate architecture.</div>';
      meta.textContent="No patch selected.";rows.innerHTML="";return;
    }
    meta.innerHTML=`<b>${esc(patch.patchId)}</b> · ${patch.layers.length} recorded physical rows · nominal ${patch.nominalThicknessMm.toFixed(3)} mm · area ${patch.areaMm2==null?"not governed":patch.areaMm2.toFixed(0)+" mm²"}<br>Materials: ${patch.materials.map(esc).join(", ")||"—"} · sides: ${patch.sides.map(esc).join(", ")||"—"} · terminations: ${patch.terminations.map(esc).join(", ")||"—"}`;
    stack.innerHTML=`<div class="ply-side-stack">${stackMarkup(patch.stacks.LEFT)}</div><div class="ply-side-stack">${stackMarkup(patch.stacks.RIGHT)}</div>`;
    rows.innerHTML=`<div class="ply-arch-row ply-arch-head"><span>Order</span><span>Ply</span><span>Material</span><span>Angle</span><span>t</span><span>Side</span><span>Surface</span><span>Termination</span></div>`+
      patch.layers.map(l=>`<div class="ply-arch-row"><span>${l.layupOrder??"?"}</span><span>${esc(l.sourcePlyId)}</span><span>${esc(l.materialId)}</span><span>${angleLabel(l.orientationDeg)}</span><span>${l.thicknessMm.toFixed(3)}</span><span>${esc(l.side)}</span><span>${esc(l.surface)}</span><span>${esc(l.termination)}</span></div>`).join("");
  }

  function renderDiff(current){
    const host=$("plyArchitectureDiff");if(!host)return;
    if(!referenceArchitecture){host.innerHTML='<div class="ply-arch-empty">Load a prior controlled Ply Book JSON to compare Rev-to-Rev architecture. Nothing is inferred automatically.</div>';return;}
    const diff=comparePlyArchitectures(current,referenceArchitecture);
    host.innerHTML=`<div class="ply-arch-diff-head"><b>${esc(diff.referenceRevision)} → ${esc(diff.currentRevision)}</b><span class="${diff.status==="UNCHANGED"?"suite-ok":"suite-warn"}">${diff.status}</span></div>
      <div class="ply-arch-diff-grid">
        <div><b>${diff.added.length}</b><span>added</span><small>${diff.added.map(x=>esc(x.id)).join(", ")||"none"}</small></div>
        <div><b>${diff.removed.length}</b><span>removed</span><small>${diff.removed.map(x=>esc(x.id)).join(", ")||"none"}</small></div>
        <div><b>${diff.changed.length}</b><span>changed</span><small>${diff.changed.map(x=>esc(x.id)+" ["+x.fields.map(esc).join(", ")+"]").join(" · ")||"none"}</small></div>
      </div>`;
  }

  function render(){
    const architecture=currentArchitecture();
    if(!selectedPatchId||!architecture.patches.some(p=>p.patchId===selectedPatchId))selectedPatchId=architecture.patches[0]?.patchId||null;
    if($("plyArchitectureIdentity"))$("plyArchitectureIdentity").textContent=`${architecture.configurationId} · ${architecture.revision} · ${architecture.status}`;
    if($("plyArchitectureSummary"))$("plyArchitectureSummary").innerHTML=`
      <div><b>${architecture.patchCount}</b><span>patches</span></div>
      <div><b>${architecture.totalRowCount}</b><span>controlled rows</span></div>
      <div><b>${architecture.totalPlyCount}</b><span>recorded physical plies</span></div>
      <div><b>${architecture.totalNominalThicknessMm.toFixed(3)}</b><span>mm summed nominal t</span></div>`;
    renderPatchList(architecture);
    renderStack(architecture.patches.find(p=>p.patchId===selectedPatchId)||null);
    renderDiff(architecture);
  }

  $("openPlyArchitectureStudio")?.addEventListener("click",()=>{$("plyArchitectureStudio").hidden=false;render();$("closePlyArchitectureStudio")?.focus();});
  $("closePlyArchitectureStudio")?.addEventListener("click",()=>{$("plyArchitectureStudio").hidden=true;$("openPlyArchitectureStudio")?.focus();});
  $("plyArchitectureRefresh")?.addEventListener("click",render);
  $("plyArchitectureExport")?.addEventListener("click",()=>{const architecture=currentArchitecture();download(`VYNDI_${architecture.revision.replaceAll(" ","_")}_ply_architecture.json`,JSON.stringify(architecture,null,2));});
  $("plyArchitectureCompareFile")?.addEventListener("change",async e=>{
    const f=e.target.files?.[0];if(!f)return;
    try{const normalized=normalizePlyBookPayload(JSON.parse(await f.text()));referenceArchitecture=buildPlyArchitecture(normalized.plyBook,{patchAreas:normalized.patchAreas,materialDensity:normalized.materialDensity});render();}
    catch(err){referenceArchitecture=null;if($("plyArchitectureDiff"))$("plyArchitectureDiff").textContent="Comparison blocked: "+err.message;}
    finally{e.target.value="";}
  });
  $("plyArchitectureClearCompare")?.addEventListener("click",()=>{referenceArchitecture=null;render();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("plyArchitectureStudio")?.hidden)$("closePlyArchitectureStudio")?.click();});
  render();
  return {render,getArchitecture:currentArchitecture,clearComparison:()=>{referenceArchitecture=null;render();}};
}
