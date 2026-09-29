function norm(v){return String(v||"").trim().toUpperCase();}
function normHash(v){return String(v||"").trim().toLowerCase();}
export function expectedCadForSize(manifest,size){
  const row=manifest?.sizes?.[norm(size)];
  if(!row)throw new Error("unsupported CAD authority size: "+size);
  return row;
}
export function assessCadAuthority({manifest,size,fileName,componentClasses=[],liveBaseline=true,geometryFingerprint=null,developmentReferences=[]}){
  const expected=expectedCadForSize(manifest,size);
  const classes=new Set((componentClasses||[]).map(norm));
  const missing=(manifest.requiredComponentClasses||[]).filter(x=>!classes.has(norm(x)));
  const exactName=String(fileName||"")===String(expected.expectedFile||"");
  const devRef=geometryFingerprint
    ?(developmentReferences||[]).find(row=>normHash(row?.sha256)===normHash(geometryFingerprint)&&(!row?.size||norm(row.size)===norm(size)))||null
    :null;
  const primary=exactName&&liveBaseline&&missing.length===0;
  const recognizedDevelopment=Boolean(devRef)&&!primary;
  const status=primary?"MATCHING_CONTROLLED_ASSEMBLY":
    recognizedDevelopment?"RECOGNIZED_DEVELOPMENT_REFERENCE":
    !fileName?"MISSING":
    !liveBaseline?"GEOMETRY_OVERRIDE":
    !exactName?"WRONG_FILE":"COMPONENT_CLASS_INCOMPLETE";
  return {
    status,
    exactName,
    liveBaseline:Boolean(liveBaseline),
    expectedFile:expected.expectedFile,
    actualFile:fileName||null,
    geometryFingerprint:geometryFingerprint||null,
    missingComponentClasses:missing,
    canBePrimary:primary,
    canBeAnalysisReference:primary||recognizedDevelopment,
    releaseEligible:primary,
    developmentReference:recognizedDevelopment?devRef:null,
    authority:primary?(manifest.releaseBoundary||"DEVELOPMENT_CAD_EVIDENCE_ONLY"):
      recognizedDevelopment?"DEVELOPMENT_REFERENCE_ONLY":
      (manifest.releaseBoundary||"DEVELOPMENT_CAD_EVIDENCE_ONLY")
  };
}
export function cadReleaseStatus(cadState){
  if(cadState?.status!=="SOLVED")return cadState?.status||"BLOCKED";
  return cadState?.evidence?.cadAuthority?.releaseEligible===true?"PASS":"BLOCKED";
}
export function cadAuthorityCoverage(manifest,evidenceBySize={}){
  const rows=Object.entries(manifest?.sizes||{}).map(([size,row])=>{
    const ev=evidenceBySize[size];
    const present=Boolean(ev?.fileName)&&ev.fileName===row.expectedFile&&ev.validated===true;
    return {size,expectedFile:row.expectedFile,present,status:present?"PRESENT":"OPEN"};
  });
  return {status:rows.every(x=>x.present)?"PASS":"PARTIAL",rows,open:rows.filter(x=>!x.present).map(x=>x.size)};
}
