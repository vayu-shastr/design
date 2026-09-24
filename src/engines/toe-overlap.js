const d2r=d=>d*Math.PI/180;
function rotate2(x,z,a){const c=Math.cos(a),s=Math.sin(a);return {x:x*c-z*s,z:x*s+z*c};}
export function toeOverlapSweep({
  bb,frontAxle,wheelRadius,crankLength,shoeLengthMm=275,cleatFromHeelMm=165,
  shoeWidthMm=100,steeringAnglesDeg=[-45,-35,-25,-15,0,15,25,35,45],crankStepDeg=2
}){
  if(!bb||!frontAxle)throw new Error("BB and front axle required");
  const toeFromPedal=Math.max(0,shoeLengthMm-cleatFromHeelMm);
  const tyreTubeRadius=Math.max(14,shoeWidthMm*.18);
  let governing=null;
  const samples=[];
  for(const steer of steeringAnglesDeg){
    const a=d2r(steer);
    for(let crank=0;crank<360;crank+=crankStepDeg){
      const ca=d2r(crank);
      const pedal={x:bb.x+crankLength*Math.cos(ca),z:bb.z+crankLength*Math.sin(ca)};
      const toe={x:pedal.x+toeFromPedal,z:pedal.z};
      const rel={x:toe.x-frontAxle.x,z:toe.z-frontAxle.z};
      const local=rotate2(rel.x,rel.z,-a);
      const radial=Math.hypot(local.x,local.z);
      const clearance=radial-wheelRadius-tyreTubeRadius;
      const row={steeringDeg:steer,crankDeg:crank,clearanceMm:clearance,toe};
      samples.push(row);
      if(!governing||row.clearanceMm<governing.clearanceMm)governing=row;
    }
  }
  return {
    status:governing?.clearanceMm<0?"OVERLAP":governing?.clearanceMm<10?"LOW_MARGIN":"CLEAR",
    governing,
    inputs:{shoeLengthMm,cleatFromHeelMm,shoeWidthMm,crankLength,wheelRadius},
    samples,
    method:"PLANAR_STEERING_CRANK_SWEEP"
  };
}
