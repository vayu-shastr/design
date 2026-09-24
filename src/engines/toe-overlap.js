const d2r=d=>d*Math.PI/180;
export function toeOverlapSweep({
  bb,frontAxle,wheelRadius,crankLength,tyreWidthMm=35,shoeLengthMm=275,cleatFromHeelMm=165,
  shoeWidthMm=100,pedalLateralMm=72.5,steeringAnglesDeg=[-45,-35,-25,-15,0,15,25,35,45],crankStepDeg=2
}){
  if(!bb||!frontAxle)throw new Error("BB and front axle required");
  const toeFromPedal=Math.max(0,shoeLengthMm-cleatFromHeelMm);
  const tyreRadius=Math.max(1,Number(tyreWidthMm)/2);
  const tyreCenterlineRadius=Math.max(1,Number(wheelRadius)-tyreRadius);
  const toeEnvelopeRadius=Math.max(10,Number(shoeWidthMm)*.25);
  let governing=null;
  const samples=[];
  for(const side of [-1,1]){
    for(const steer of steeringAnglesDeg){
      const a=d2r(steer),tx=Math.cos(a),ty=Math.sin(a),nx=-Math.sin(a),ny=Math.cos(a);
      for(let crank=0;crank<360;crank+=crankStepDeg){
        const ca=d2r(crank);
        const pedal={x:bb.x+crankLength*Math.cos(ca),y:bb.y+side*pedalLateralMm,z:bb.z+crankLength*Math.sin(ca)};
        const toe={x:pedal.x+toeFromPedal,y:pedal.y,z:pedal.z};
        const rx=toe.x-frontAxle.x,ry=toe.y-frontAxle.y,rz=toe.z-frontAxle.z;
        const inPlaneHorizontal=rx*tx+ry*ty;
        const lateral=rx*nx+ry*ny;
        const radialInPlane=Math.hypot(inPlaneHorizontal,rz);
        const distanceToTyreCenterline=Math.hypot(radialInPlane-tyreCenterlineRadius,lateral);
        const clearance=distanceToTyreCenterline-tyreRadius-toeEnvelopeRadius;
        const row={side:side<0?"LEFT":"RIGHT",steeringDeg:steer,crankDeg:crank,clearanceMm:clearance,toe};
        samples.push(row);
        if(!governing||row.clearanceMm<governing.clearanceMm)governing=row;
      }
    }
  }
  return {
    status:governing?.clearanceMm<0?"OVERLAP":governing?.clearanceMm<10?"LOW_MARGIN":"CLEAR",
    governing,
    inputs:{shoeLengthMm,cleatFromHeelMm,shoeWidthMm,pedalLateralMm,crankLength,wheelRadius,tyreWidthMm,frontAxle:{...frontAxle},bb:{...bb}},
    samples,
    method:"3D_STEERED_WHEEL_TORUS_ENVELOPE_CRANK_SWEEP",
    note:"Development screening model. Final toe-overlap release requires configured shoe/pedal/crank and controlled wheel/tyre geometry."
  };
}
