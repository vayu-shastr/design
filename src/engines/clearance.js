export function retainedClearance({staticGap,tolerance=0,paint=0,deflection=0,measurementUncertainty=0}){
  const values={staticGap,tolerance,paint,deflection,measurementUncertainty};
  for(const [k,v] of Object.entries(values)) if(!Number.isFinite(+v)) return {status:"UNSOLVED",reason:"Missing "+k};
  return {status:"SOLVED",retained:+staticGap-Math.abs(+tolerance)-Math.abs(+paint)-Math.abs(+deflection)-Math.abs(+measurementUncertainty)};
}
export function clearanceStatus(retained,{minimum=7,preferredLow=10,preferredHigh=12}={}){
  if(!Number.isFinite(+retained)) return "UNSOLVED";
  if(retained<minimum) return "FAIL";
  if(retained<preferredLow) return "PASS_MINIMUM";
  if(retained<=preferredHigh) return "PREFERRED";
  return "PASS";
}
export function sweepRecord({angles,gaps}){
  if(!angles?.length||angles.length!==gaps?.length) throw new Error("angles/gaps mismatch");
  let i=0; for(let k=1;k<gaps.length;k++) if(gaps[k]<gaps[i])i=k;
  return {minGap:gaps[i],governingAngle:angles[i],samples:angles.map((angle,k)=>({angle,gap:gaps[k]}))};
}
