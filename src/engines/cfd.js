export function airProperties({temperatureC=20,pressurePa=101325}={}){
  const T=273.15+Number(temperatureC),R=287.058,rho=Number(pressurePa)/(R*T);
  const mu0=1.716e-5,T0=273.15,S=111;
  const mu=mu0*(T/T0)**1.5*(T0+S)/(T+S);
  return {rhoKgM3:rho,dynamicViscosityPaS:mu};
}
export function reynoldsNumber({speedMS,lengthM,air}){
  const a=air||airProperties();
  return a.rhoKgM3*Number(speedMS)*Number(lengthM)/a.dynamicViscosityPaS;
}
export function buildCfdCase({configurationId,geometryFingerprint,speedsMS=[8.33,11.11,13.89],yawDeg=[0,5,10,15],referenceAreaM2=null,temperatureC=20,pressurePa=101325}){
  if(!configurationId)throw new Error("configurationId required");
  return {
    schema:"VYNDI_CFD_CASE_V1",configurationId,geometryFingerprint:geometryFingerprint||null,
    conditions:{speedsMS,yawDeg,temperatureC,pressurePa},
    referenceAreaM2,
    solver:{required:"SIEMENS_SIMCENTER_OR_EQUIVALENT",status:"NOT_RUN"},
    outputsRequired:["Cd","Cl","Cm","CdA","pressureField","wallShear","separationNotes"],
    releaseAuthority:"EXTERNAL_SOLVER_EVIDENCE_REQUIRED"
  };
}
export function validateCfdResult(result,caseDef){
  const e=[];
  if(!result)e.push("result missing");
  if(result?.configurationId!==caseDef?.configurationId)e.push("configuration mismatch");
  if(caseDef?.geometryFingerprint&&result?.geometryFingerprint!==caseDef.geometryFingerprint)e.push("geometry fingerprint mismatch");
  if(!Array.isArray(result?.rows)||!result.rows.length)e.push("result rows missing");
  for(const [i,r] of (result?.rows||[]).entries()){
    for(const k of ["speedMS","yawDeg","Cd"])if(!Number.isFinite(+r[k]))e.push(`row ${i} missing ${k}`);
  }
  return {ok:e.length===0,status:e.length?"BLOCKED":"ACCEPTED_FOR_DEVELOPMENT",errors:e};
}
export function cdaFromResult(row,referenceAreaM2){
  if(!Number.isFinite(+row?.Cd)||!Number.isFinite(+referenceAreaM2))return null;
  return +row.Cd*+referenceAreaM2;
}
