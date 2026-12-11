// Development-only integration. No implied material qualification or production release.
export function summarizePatchStacks(plies, analysis=null) {
  const stacks=new Map();
  for(const row of Array.isArray(plies)?plies:[]){
    const patchId=typeof row.patchId==='string'?row.patchId.trim():'';
    const quantity=Number(row.quantity),thickness=Number(row.thicknessMm);
    const side=row.side;
    if(!patchId||!Number.isSafeInteger(quantity)||quantity<1||!Number.isFinite(thickness)||thickness<=0||!['BOTH','LEFT','RIGHT'].includes(side))continue;
    for(const s of side==='BOTH'?['LEFT','RIGHT']:[side]){
      const key=JSON.stringify([patchId,s]);
      if(!stacks.has(key))stacks.set(key,{patchId,side:s,count:0,thicknessMm:0});
      const stack=stacks.get(key);
      stack.count+=quantity;stack.thicknessMm+=quantity*thickness;
    }
  }
  return [...stacks.values()].map(stack=>{
    const fi=analysis?.governing?.failure?.FI;
    const matching=analysis?.patchId===stack.patchId&&analysis?.side===stack.side&&analysis?.orderStatus==='VERIFIED_OML_TO_IML'&&typeof fi==='number'&&Number.isFinite(fi);
    return {...stack,thicknessMm:Number(stack.thicknessMm.toFixed(6)),failureIndex:matching?fi:null,status:matching?(analysis.status==='PASS'?'SCREENED / REVIEW':'REVIEW REQUIRED'):'UNSOLVED'};
  });
}
export function renderPatchRequirements(host,suite){
  if(!host)return;
  const rows=summarizePatchStacks(suite?.plyBook?.plies,suite?.laminateAnalysis);
  const doc=host.ownerDocument;
  host.replaceChildren();
  if(!rows.length){
    const empty=doc.createElement('p');
    empty.textContent='No valid patch-side ply quantities recorded. Add or import a controlled Ply Book. No required ply count is inferred.';
    host.append(empty);return;
  }
  for(const row of rows){
    const line=doc.createElement('div');line.className='ply-grid';
    const values=[row.patchId+' / '+row.side,row.count+' plies · '+row.thicknessMm.toFixed(3)+' mm',row.failureIndex===null?'—':'FI '+row.failureIndex.toFixed(3),row.status];
    for(const [i,value] of values.entries()){
      const span=doc.createElement('span');span.textContent=value;
      if(i===3)span.className='ply-status '+(row.failureIndex===null?'pending':row.status==='SCREENED / REVIEW'?'base':'reinforce');
      line.append(span);
    }
    host.append(line);
  }
}
export function evaluateFreecadInspection(data){
  const valid=data?.worker_ok===true&&data?.finite===true&&data?.shape_valid===true&&data?.roundtrip_valid===true&&data?.invalid_solids===0&&Number.isSafeInteger(data?.solids)&&data.solids>0&&Number.isSafeInteger(data?.faces)&&data.faces>0&&Number.isFinite(data?.volume_mm3)&&data.volume_mm3>0;
  return {status:valid?'GEOMETRY_SCREENED':'REVIEW_REQUIRED',productionAuthorized:false};
}
export const MAX_STEP_BYTES=10_000_000; // JSON/base64 stays below Companion's 15 MB request limit.
function encodeBytes(bytes){
  const parts=[];for(let i=0;i<bytes.length;i+=8192)parts.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
  return btoa(parts.join(''));
}
export function initFreecadInspection(doc=document){
  const byId=id=>doc.getElementById(id), health=byId('freecadHealth'), inspect=byId('freecadInspectStep'), output=byId('freecadInspectionStatus'), picker=byId('stepFile');
  if(!health||!inspect||!output||!picker)return;
  let file=null,busy=false;
  const display=message=>{output.textContent=message;};
  const token=()=>{const entered=byId('freecadPairingToken')?.value.trim();if(entered)return entered;try{return localStorage.getItem('vaos_companion_token')||'';}catch{return '';}};
  async function request(path,payload){
    const auth=token();if(!auth)throw Error('Pair VAOS Companion or enter its local pairing token.');
    const response=await fetch('http://127.0.0.1:47831/api/freecad/'+path,{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+auth,...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(payload?75000:5000),cache:'no-store'});
    const data=await response.json();if(!response.ok||data.ok!==true)throw Error(data.error||('HTTP '+response.status));return data;
  }
  function update(){health.disabled=busy;inspect.disabled=busy||!file;}
  picker.addEventListener('change',()=>{file=picker.files?.[0]||null;display(file?'Selected '+file.name+' — inspection not run.':'Select a STEP file.');update();});
  health.addEventListener('click',async()=>{busy=true;update();try{const data=await request('health');display(data.available?('Local FreeCAD available. Component assembly: '+(data.assemblyAvailable?'available':'not available')+'. Select and inspect a STEP file.'):'Companion reachable; FreeCAD executable or worker unavailable.');}catch(e){display('FreeCAD unavailable: '+e.message);}finally{busy=false;update();}});
  inspect.addEventListener('click',async()=>{
    if(!file||busy)return;
    const selected=file;
    if(!/\.(step|stp)$/i.test(selected.name)||selected.size<1||selected.size>MAX_STEP_BYTES){display('Select a nonempty STEP/STP file up to 10 MB. Larger files require local inspection.');return;}
    busy=true;update();display('Inspecting locally in FreeCAD…');
    try{
      const buf=await selected.arrayBuffer(), bytes=new Uint8Array(buf);
      const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))].map(b=>b.toString(16).padStart(2,'0')).join('');
      const data=await request('inspect-step',{filename:selected.name,contentBase64:encodeBytes(bytes),role:'frameset'});
      if(data.sha256!==sha)throw Error('Inspection input hash mismatch.');
      if(file!==selected){display('STEP selection changed. Inspect the current file.');return;}
      const result=evaluateFreecadInspection(data);
      display([result.status,selected.name,'SHA-256: '+sha,'Solids: '+(data.solids??'unavailable')+' · Faces: '+(data.faces??'unavailable')+' · Volume mm³: '+(data.volume_mm3??'unavailable'),'Shape valid: '+(data.shape_valid===true?'yes':'not verified')+' · Round-trip valid: '+(data.roundtrip_valid===true?'yes':'not verified'),data.worker_error||'', 'Development inspection only — no design or production release.'].filter(Boolean).join('\n'));
    }catch(e){display('FreeCAD inspection unavailable: '+e.message);}finally{busy=false;update();}
  });update();
}
export function initComponentStudio(doc=document){
 const get=id=>doc.getElementById(id);
 const build=get('freecadAssembleVariant'),load=get('freecadLoadCandidate'),download=get('freecadDownloadCandidate'),evidence=get('freecadDownloadEvidence'),status=get('freecadAssemblyStatus'),datum=get('freecadCommonDatum');
 const inputs=[...doc.querySelectorAll('[data-freecad-component]')];
 if(!build||!load||!download||!evidence||!status||!datum||!inputs.length)return;
 let candidate=null,busy=false,revision=0;
 const show=s=>{status.textContent=s;};
 const files=()=>inputs.flatMap(i=>i.files?.[0]?[{role:i.dataset.freecadComponent,file:i.files[0]}]:[]);
 const update=()=>{
   const roles=new Set(files().map(p=>p.role));
   build.disabled=busy||!datum.checked||!['frame','fork','seatpost'].every(r=>roles.has(r));
   for(const control of [load,download,evidence])control.disabled=busy||!candidate;
 };
 const invalidate=()=>{revision++;candidate=null;show('Selection changed — candidate must be rebuilt.');update();};
 for(const input of inputs)input.addEventListener('change',invalidate);
 datum.addEventListener('change',invalidate);
 const sha256=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
 const bytesFromBase64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 function save(blob,name){const url=URL.createObjectURL(blob),link=doc.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 build.addEventListener('click',async()=>{
   if(build.disabled)return;
   const start=revision,selected=files();candidate=null;busy=true;update();show('Building local FreeCAD development assembly…');
   try{
     const total=selected.reduce((s,p)=>s+p.file.size,0);
     if(total>MAX_STEP_BYTES||selected.some(p=>!p.file.size||!/\.(step|stp)$/i.test(p.file.name)))throw Error('Select nonempty STEP files; combined input limit 10 MB.');
     const token=get('freecadPairingToken')?.value.trim()||localStorage.getItem('vaos_companion_token');
     if(!token)throw Error('Pair the local VAOS Companion first.');
     const parts=[],hashes=new Map();
     for(const p of selected){const bytes=new Uint8Array(await p.file.arrayBuffer());hashes.set(p.role,await sha256(bytes));parts.push({role:p.role,filename:p.file.name,contentBase64:encodeBytes(bytes)});}
     const response=await fetch('http://127.0.0.1:47831/api/freecad/assemble-variant',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({parts,commonDatumConfirmed:true}),cache:'no-store',signal:AbortSignal.timeout(105000)});
     const data=await response.json();
     if(!response.ok||data.ok!==true||data.status!=='DEVELOPMENT_CANDIDATE'||data.productionAuthorized!==false||data.clearanceAuthorized!==false)throw Error(data.error||'Assembly receipt invalid.');
     if(start!==revision){show('Inputs changed during assembly — rebuild required.');return;}
     if(!Array.isArray(data.components)||data.components.length!==parts.length||new Set(data.components.map(p=>p.role)).size!==parts.length||data.components.some(p=>hashes.get(p.role)!==p.sha256))throw Error('Assembly source hash mismatch.');
     const bytes=bytesFromBase64(data.contentBase64);
     if(await sha256(bytes)!==data.sha256)throw Error('Candidate STEP hash mismatch.');
     if(start!==revision){show('Inputs changed during assembly — rebuild required.');return;}
     const {contentBase64,...receipt}=data;
     candidate={bytes,receipt};
     const pairs=data.receipt?.interference_screening||[];
     const review=pairs.filter(p=>p.status==='OVERLAP_REVIEW'||p.status==='UNSOLVED');
     show(['DEVELOPMENT CANDIDATE — NOT RELEASED',parts.length+' components · '+data.receipt.solids+' solids','SHA-256: '+data.sha256,'Interference pairs requiring review: '+review.length,...review.map(p=>p.roles.join(' / ')+': '+p.status+(p.overlap_volume_mm3==null?'':' · '+p.overlap_volume_mm3+' mm³')),'Common datum is user confirmed, not independently verified.'].join('\n'));
   }catch(e){show('Assembly unavailable: '+e.message);}finally{busy=false;update();}
 });
 load.addEventListener('click',()=>{if(!candidate)return;try{const transfer=new DataTransfer();transfer.items.add(new File([candidate.bytes],'vaea-development-candidate.step',{type:'application/step'}));const picker=get('stepFile');picker.files=transfer.files;picker.dispatchEvent(new Event('change',{bubbles:true}));}catch(e){show('Viewer import unavailable. Download the candidate STEP and use the existing STEP picker.');}});
 download.addEventListener('click',()=>{if(candidate)save(new Blob([candidate.bytes],{type:'application/step'}),'vaea-development-candidate.step');});
 evidence.addEventListener('click',()=>{if(candidate)save(new Blob([JSON.stringify(candidate.receipt,null,2)],{type:'application/json'}),'vaea-development-candidate-evidence.json');});
 update();
}
// Historical files are local-only and never admitted to the current Ply Book.
export const HISTORICAL_CALCULATOR_SHA256='d56c161ce03a981aca1bb19d9bfa25a201215adada91a32b9bab74da30382835';
export function isolateHistoricalCalculator(source){
 const policy='<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; script-src &apos;unsafe-inline&apos;; style-src &apos;unsafe-inline&apos;; img-src data: blob:; connect-src &apos;none&apos;; font-src &apos;none&apos;; base-uri &apos;none&apos;; form-action &apos;none&apos;">';
 if(!/<head(?:\s[^>]*)?>/i.test(source))throw Error('Historical calculator head missing.');
 return source.replace(/<head(?:\s[^>]*)?>/i,m=>m+policy);
}
export function initHistoricalEngineering(doc=document){
 const get=id=>doc.getElementById(id);
 const room=get('historicalEngineeringRoom'),open=get('openHistoricalEngineering'),close=get('closeHistoricalEngineering'),picker=get('historicalCalculatorFile'),frame=get('historicalCalculatorFrame'),status=get('historicalCalculatorStatus'),ply=get('historicalPlyFile'),plyStatus=get('historicalPlyStatus'),select=get('historicalDocumentSelect'),content=get('historicalDocumentText');
 if(![room,open,close,picker,frame,status,ply,plyStatus,select,content].every(Boolean))return;
 let documents=[],sequence=0,plySequence=0;
 open.addEventListener('click',()=>{room.hidden=false;close.focus();});
 close.addEventListener('click',()=>{room.hidden=true;open.focus();});
 picker.addEventListener('change',async()=>{
   const n=++sequence;frame.hidden=true;frame.removeAttribute('srcdoc');
   try{
     const file=picker.files?.[0];if(!file)return;
     if(file.size>1000000)throw Error('Historical HTML exceeds size limit.');
     const bytes=await file.arrayBuffer();
     const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
     if(n!==sequence)return;
     if(sha!==HISTORICAL_CALCULATOR_SHA256)throw Error('File does not match the recovered Rev 5.2 calculator SHA-256.');
     frame.srcdoc=isolateHistoricalCalculator(new TextDecoder().decode(bytes));frame.hidden=false;
     status.textContent='Recovered Rev 5.2 · 15-module historical calculator · isolated local reference, not released engineering.';
   }catch(e){if(n===sequence)status.textContent='Historical calculator blocked: '+e.message;}
 });
 select.addEventListener('change',()=>{const d=documents[Number(select.value)];content.textContent=d?d.title+'\nRevision: '+d.revision+' · '+d.status+'\n\n'+d.text:'';});
 ply.addEventListener('change',async()=>{
   const n=++plySequence;documents=[];select.replaceChildren();content.textContent='';
   try{
     const file=ply.files?.[0];if(!file)return;
     if(file.size>1000000)throw Error('Historical reference exceeds size limit.');
     const data=JSON.parse(await file.text());if(n!==plySequence)return;
     if(data.schema!=='VAOS_HISTORICAL_ENGINEERING_REFERENCE_V1'||data.status!=='HISTORICAL_REFERENCE_ONLY'||data.productionAuthorized!==false||!Array.isArray(data.sources)||data.sources.length>100)throw Error('Historical reference contract invalid.');
     documents=data.sources.filter(x=>typeof x.title==='string'&&typeof x.text==='string');
     if(data.rev53PlyBook)documents.push({title:'Rev 5.3 structured source tables',revision:'5.3',status:'Historical reference only',text:JSON.stringify(data.rev53PlyBook,null,2)});
     documents.forEach((d,i)=>{const option=doc.createElement('option');option.value=String(i);option.textContent=d.title;select.append(option);});
     plyStatus.textContent=documents.length+' local reference views · no active laminate state modified.';
     select.dispatchEvent(new Event('change'));
   }catch(e){if(n===plySequence)plyStatus.textContent='Historical reference blocked: '+e.message;}
 });
}
if(typeof document!=='undefined'){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{initFreecadInspection();initComponentStudio();initHistoricalEngineering();},{once:true});
  else {initFreecadInspection();initComponentStudio();initHistoricalEngineering();}
}
