function norm(v){return String(v||"").trim().toUpperCase();}
export function expectedCadForSize(manifest,size){
  const row=manifest?.sizes?.[norm(size)];
  if(!row)throw new Error("unsupported CAD authority size: "+size);
  return row;
}
export function assessCadAuthority({manifest,size,fileName,componentClasses=[],liveBaseline=true}){
  const expected=expectedCadForSize(manifest,size);
  const classes=new Set((componentClasses||[]).map(norm));
  const missing=(manifest.requiredComponentClasses||[]).filter(x=>!classes.has(norm(x)));
  const exactName=String(fileName||"")===String(expected.expectedFile||"");
  const status=exactName&&liveBaseline&&missing.length===0?"MATCHING_CONTROLLED_ASSEMBLY":
    !fileName?"MISSING":
    !liveBaseline?"GEOMETRY_OVERRIDE":
    !exactName?"WRONG_FILE":"COMPONENT_CLASS_INCOMPLETE";
  return {
    status,
    exactName,
    liveBaseline:Boolean(liveBaseline),
    expectedFile:expected.expectedFile,
    actualFile:fileName||null,
    missingComponentClasses:missing,
    canBePrimary:status==="MATCHING_CONTROLLED_ASSEMBLY",
    authority:manifest.releaseBoundary||"DEVELOPMENT_CAD_EVIDENCE_ONLY"
  };
}
export function cadAuthorityCoverage(manifest,evidenceBySize={}){
  const rows=Object.entries(manifest?.sizes||{}).map(([size,row])=>{
    const ev=evidenceBySize[size];
    const present=Boolean(ev?.fileName)&&ev.fileName===row.expectedFile&&ev.validated===true;
    return {size,expectedFile:row.expectedFile,present,status:present?"PRESENT":"OPEN"};
  });
  return {status:rows.every(x=>x.present)?"PASS":"PARTIAL",rows,open:rows.filter(x=>!x.present).map(x=>x.size)};
}
