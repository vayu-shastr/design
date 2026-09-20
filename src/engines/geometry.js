const d2r=d=>d*Math.PI/180;
export function tyreRadius({bsd=622,inflatedHeight}){ return bsd/2+Number(inflatedHeight); }
export function tyreOD(args){ return 2*tyreRadius(args); }
export function mechanicalTrail({headAngleDeg,forkOffset,wheelRadius}){
  const a=d2r(headAngleDeg);
  return (wheelRadius*Math.cos(a)-forkOffset)/Math.sin(a);
}
export function rearCentreHorizontal({chainstay,bbDrop}){
  const v=chainstay*chainstay-bbDrop*bbDrop;
  if(v<=0) throw new Error("chainstay must exceed BB drop");
  return Math.sqrt(v);
}
export function frontCentreFromWheelbase({wheelbase,chainstay,bbDrop}){
  return wheelbase-rearCentreHorizontal({chainstay,bbDrop});
}
export function wheelbaseFromFrontCentre({frontCentre,chainstay,bbDrop}){
  return frontCentre+rearCentreHorizontal({chainstay,bbDrop});
}
export function bbHeight({wheelRadius,bbDrop}){ return wheelRadius-bbDrop; }
export function crankGroundClearance({wheelRadius,bbDrop,crankLength,pedalThickness=0}){
  return bbHeight({wheelRadius,bbDrop})-crankLength-pedalThickness;
}
export function interpolateStations(stations,s){
  const t=[...stations].sort((a,b)=>a[0]-b[0]);
  if(s<=t[0][0]) return t[0].slice(1);
  if(s>=t.at(-1)[0]) return t.at(-1).slice(1);
  for(let i=0;i<t.length-1;i++){
    const a=t[i],b=t[i+1];
    if(s>=a[0]&&s<=b[0]){
      const q=(s-a[0])/(b[0]-a[0]);
      return a.slice(1).map((v,j)=>v+(b[j+1]-v)*q);
    }
  }
  throw new Error("station interpolation failed");
}
export function k75SectionAt(baseline,s){
  const [length,thickness]=interpolateStations(baseline.k75.section_morph,s);
  const relief=interpolateStations(baseline.k75.wheel_relief_mm,s)[0]||0;
  return {s,length,thickness,relief,lambda:baseline.k75.lambda};
}
export function clearanceGate(gap,{minimum,preferred}){
  if(!Number.isFinite(gap)) return {status:"UNSOLVED"};
  if(gap<minimum) return {status:"FAIL",margin:gap-minimum};
  if(gap<preferred[0]) return {status:"PASS_MINIMUM",margin:gap-minimum};
  if(gap<=preferred[1]) return {status:"PREFERRED",margin:gap-minimum};
  return {status:"PASS",margin:gap-minimum};
}
export function derivedGeometry(input){
  const wheelRadius=tyreRadius(input.tyre);
  return {
    wheelRadius,
    tyreOD:2*wheelRadius,
    trail:mechanicalTrail({headAngleDeg:input.headAngleDeg,forkOffset:input.forkOffset,wheelRadius}),
    rearCentreHorizontal:rearCentreHorizontal({chainstay:input.chainstay,bbDrop:input.bbDrop}),
    frontCentre:frontCentreFromWheelbase({wheelbase:input.wheelbase,chainstay:input.chainstay,bbDrop:input.bbDrop}),
    bbHeight:bbHeight({wheelRadius,bbDrop:input.bbDrop}),
    crankGroundClearance:crankGroundClearance({wheelRadius,bbDrop:input.bbDrop,crankLength:input.crankLength,pedalThickness:input.pedalThickness||0})
  };
}
