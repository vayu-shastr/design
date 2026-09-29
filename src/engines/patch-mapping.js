function text(v){return String(v??"").trim();}
function ints(values,label){
  if(!Array.isArray(values)||!values.length)throw new Error(label+" requires at least one integer index");
  const out=values.map(Number);
  if(out.some(v=>!Number.isInteger(v)||v<0))throw new Error(label+" must contain non-negative integer indices");
  return [...new Set(out)];
}
function normalizeStepTarget(row,i){
  const meshIndex=Number(row?.meshIndex);
  if(!Number.isInteger(meshIndex)||meshIndex<0)throw new Error(`stepTargets[${i}].meshIndex must be a non-negative integer`);
  const hasFaces=Array.isArray(row?.brepFaceIndices)&&row.brepFaceIndices.length;
  const hasTriangles=Array.isArray(row?.triangleIndices)&&row.triangleIndices.length;
  if(!hasFaces&&!hasTriangles)throw new Error(`stepTargets[${i}] requires brepFaceIndices or triangleIndices`);
  return {
    meshIndex,
    brepFaceIndices:hasFaces?ints(row.brepFaceIndices,`stepTargets[${i}].brepFaceIndices`):[],
    triangleIndices:hasTriangles?ints(row.triangleIndices,`stepTargets[${i}].triangleIndices`):[]
  };
}
function normalizeFeaTarget(row,i){
  const elementId=text(row?.elementId);
  const meshIndex=Number(row?.meshIndex);
  if(!elementId)throw new Error(`feaElementTargets[${i}].elementId is required`);
  if(!Number.isInteger(meshIndex)||meshIndex<0)throw new Error(`feaElementTargets[${i}].meshIndex must be a non-negative integer`);
  return {elementId,meshIndex,triangleIndices:ints(row?.triangleIndices,`feaElementTargets[${i}].triangleIndices`)};
}
export function normalizeVerifiedPatchMapping(payload,{configurationId,geometryFingerprint,cadGeometryFingerprint}={}){
  if(payload?.schema!=="VYNDI_PATCH_MAPPING_V1")throw new Error("unsupported mapping schema");
  if(text(payload.configurationId)!==text(configurationId))throw new Error("mapping configuration mismatch");
  if(text(payload.geometryFingerprint)!==text(geometryFingerprint))throw new Error("mapping geometry fingerprint does not match current Workbench");
  if(!text(payload.cadGeometryFingerprint))throw new Error("cadGeometryFingerprint (loaded STEP SHA-256) is required");
  if(text(cadGeometryFingerprint)&&text(payload.cadGeometryFingerprint)!==text(cadGeometryFingerprint))throw new Error("mapping STEP SHA-256 does not match the loaded CAD");
  if(!text(payload.meshFingerprint))throw new Error("meshFingerprint is required");
  if(!text(payload.evidenceRef))throw new Error("evidenceRef is required");
  if(!Array.isArray(payload.mappings)||!payload.mappings.length)throw new Error("mappings array is required");
  const seen=new Set();
  const mappings=payload.mappings.map((row,i)=>{
    const patchId=text(row?.patchId),cadFaceSet=text(row?.cadFaceSet),feaSet=text(row?.feaSet);
    if(!patchId)throw new Error(`mappings[${i}].patchId is required`);
    if(seen.has(patchId))throw new Error("duplicate patch mapping "+patchId);
    seen.add(patchId);
    if(!cadFaceSet||!feaSet)throw new Error(`mappings[${i}] requires cadFaceSet and feaSet`);
    if(!Array.isArray(row.stepTargets)||!row.stepTargets.length)throw new Error(`mappings[${i}].stepTargets is required for real STEP highlighting`);
    if(!Array.isArray(row.feaElementTargets)||!row.feaElementTargets.length)throw new Error(`mappings[${i}].feaElementTargets is required for real FEA element highlighting`);
    return {
      patchId,cadFaceSet,feaSet,
      stepTargets:row.stepTargets.map(normalizeStepTarget),
      feaElementTargets:row.feaElementTargets.map(normalizeFeaTarget),
      note:text(row.note)
    };
  });
  return {
    schema:"VYNDI_PATCH_MAPPING_V1",
    configurationId:text(payload.configurationId),
    geometryFingerprint:text(payload.geometryFingerprint),
    cadGeometryFingerprint:text(payload.cadGeometryFingerprint),
    meshFingerprint:text(payload.meshFingerprint),
    evidenceRef:text(payload.evidenceRef),
    mappings
  };
}
