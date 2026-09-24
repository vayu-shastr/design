function v(x=0,y=0,z=0){return {x:Number(x),y:Number(y),z:Number(z)};}
function midpoint(a,b){return v((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);}
function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);}
function along(a,b,d){
  const L=distance(a,b)||1;
  return v(a.x+(b.x-a.x)*d/L,a.y+(b.y-a.y)*d/L,a.z+(b.z-a.z)*d/L);
}
export const DEFAULT_ASSEMBLY_CONFIG=Object.freeze({
  bb:{standard:"T47 INTERNAL",shellWidthMm:85.5,faceAllowanceMm:0.25},
  headset:{upper:"IS41",lower:"IS52",contactAngle:"45x36",steererUpperIn:1.25,steererLowerIn:1.5},
  seatpost:{diameterMm:27.2,exposedMm:220,insertionMm:120},
  wheels:{bsdMm:622,rimInternalMm:25,rimDepthMm:45,tyreWidthMm:35,tyreHeightMm:35},
  axles:{front:{diameterMm:12,widthMm:100},rear:{diameterMm:12,widthMm:142}},
  brakes:{frontRotorMm:160,rearRotorMm:140,standard:"FLAT_MOUNT"},
  cockpit:{stemLengthMm:90,barWidthMm:400},
  drivetrain:{chainringTeeth:50,chainringDiameterMm:210,udh:true},
  routing:{penetrationDiameterMm:6}
});
function component(id,kind,shape,center,dimensions,meta={}){return {id,kind,shape,center,dimensions,meta};}
export function buildParametricAssembly({preview,config={}}){
  if(!preview?.nodes)throw new Error("preview geometry required");
  const C={
    ...DEFAULT_ASSEMBLY_CONFIG,...config,
    bb:{...DEFAULT_ASSEMBLY_CONFIG.bb,...config.bb},
    headset:{...DEFAULT_ASSEMBLY_CONFIG.headset,...config.headset},
    seatpost:{...DEFAULT_ASSEMBLY_CONFIG.seatpost,...config.seatpost},
    wheels:{...DEFAULT_ASSEMBLY_CONFIG.wheels,...config.wheels},
    axles:{
      front:{...DEFAULT_ASSEMBLY_CONFIG.axles.front,...config.axles?.front},
      rear:{...DEFAULT_ASSEMBLY_CONFIG.axles.rear,...config.axles?.rear}
    },
    brakes:{...DEFAULT_ASSEMBLY_CONFIG.brakes,...config.brakes},
    cockpit:{...DEFAULT_ASSEMBLY_CONFIG.cockpit,...config.cockpit},
    drivetrain:{...DEFAULT_ASSEMBLY_CONFIG.drivetrain,...config.drivetrain},
    routing:{...DEFAULT_ASSEMBLY_CONFIG.routing,...config.routing}
  };
  const n=preview.nodes,wheelRadius=preview.wheelRadius;
  const seatDir={x:(n.seatTop.x-n.bb.x),y:(n.seatTop.y-n.bb.y),z:(n.seatTop.z-n.bb.z)};
  const seatLen=Math.hypot(seatDir.x,seatDir.y,seatDir.z)||1;
  const seatTopExtended=v(
    n.seatTop.x+seatDir.x/seatLen*C.seatpost.exposedMm,
    n.seatTop.y+seatDir.y/seatLen*C.seatpost.exposedMm,
    n.seatTop.z+seatDir.z/seatLen*C.seatpost.exposedMm
  );
  const headAxis=along(n.headBottom,n.headTop,distance(n.headBottom,n.headTop)+C.cockpit.stemLengthMm*.25);
  const stemEnd=v(headAxis.x+C.cockpit.stemLengthMm,headAxis.y,headAxis.z);
  const saddleCenter=v(seatTopExtended.x+18,seatTopExtended.y,seatTopExtended.z+12);
  const dtMid=midpoint(n.bb,n.junction);
  const fdPort=along(n.bb,n.seatTop,Math.min(130,distance(n.bb,n.seatTop)*.35));
  const rdPort=along(n.bb,n.junction,Math.min(115,distance(n.bb,n.junction)*.28));
  const components=[
    component("WHEEL_REAR","wheel","torus",n.rear,{majorRadiusMm:wheelRadius-C.wheels.tyreHeightMm/2,tubeRadiusMm:C.wheels.tyreHeightMm/2,widthMm:C.wheels.tyreWidthMm},{rimInternalMm:C.wheels.rimInternalMm,rimDepthMm:C.wheels.rimDepthMm}),
    component("WHEEL_FRONT","wheel","torus",n.front,{majorRadiusMm:wheelRadius-C.wheels.tyreHeightMm/2,tubeRadiusMm:C.wheels.tyreHeightMm/2,widthMm:C.wheels.tyreWidthMm},{rimInternalMm:C.wheels.rimInternalMm,rimDepthMm:C.wheels.rimDepthMm}),
    component("RIM_REAR","rim","torus",n.rear,{majorRadiusMm:622/2+8,tubeRadiusMm:3,widthMm:Math.max(5,C.wheels.rimInternalMm+5)},{depthMm:C.wheels.rimDepthMm,internalMm:C.wheels.rimInternalMm}),
    component("RIM_FRONT","rim","torus",n.front,{majorRadiusMm:622/2+8,tubeRadiusMm:3,widthMm:Math.max(5,C.wheels.rimInternalMm+5)},{depthMm:C.wheels.rimDepthMm,internalMm:C.wheels.rimInternalMm}),
    component("AXLE_REAR","axle","cylinder",n.rear,{radiusMm:C.axles.rear.diameterMm/2,lengthMm:C.axles.rear.widthMm,axis:"Y"}),
    component("AXLE_FRONT","axle","cylinder",n.front,{radiusMm:C.axles.front.diameterMm/2,lengthMm:C.axles.front.widthMm,axis:"Y"}),
    component("ROTOR_REAR","brake","disc",v(n.rear.x,C.axles.rear.widthMm/2-8,n.rear.z),{radiusMm:C.brakes.rearRotorMm/2,thicknessMm:1.8,axis:"Y"},{standard:C.brakes.standard}),
    component("ROTOR_FRONT","brake","disc",v(n.front.x,C.axles.front.widthMm/2-8,n.front.z),{radiusMm:C.brakes.frontRotorMm/2,thicknessMm:1.8,axis:"Y"},{standard:C.brakes.standard}),
    component("CALIPER_REAR","brake","box",v(n.rear.x+35,C.axles.rear.widthMm/2-12,n.rear.z+55),{x:54,y:28,z:72},{standard:C.brakes.standard,releaseAuthority:"CONFIGURED_CALIPER_CAD_REQUIRED"}),
    component("CALIPER_FRONT","brake","box",v(n.front.x-35,C.axles.front.widthMm/2-12,n.front.z+55),{x:54,y:28,z:72},{standard:C.brakes.standard,releaseAuthority:"CONFIGURED_CALIPER_CAD_REQUIRED"}),
    component("BB_SHELL","interface","cylinder",n.bb,{radiusMm:25,lengthMm:C.bb.shellWidthMm,axis:"Y"},{standard:C.bb.standard,faceAllowanceMm:C.bb.faceAllowanceMm}),
    component("HEADSET_UPPER","interface","cylinder",n.headTop,{radiusMm:20.5,lengthMm:8,axis:"HEAD"},{standard:C.headset.upper,contactAngle:C.headset.contactAngle}),
    component("HEADSET_LOWER","interface","cylinder",n.headBottom,{radiusMm:26,lengthMm:8,axis:"HEAD"},{standard:C.headset.lower,contactAngle:C.headset.contactAngle}),
    component("SEATPOST","interface","segment",midpoint(n.seatTop,seatTopExtended),{radiusMm:C.seatpost.diameterMm/2,a:n.seatTop,b:seatTopExtended},{diameterMm:C.seatpost.diameterMm,insertionMm:C.seatpost.insertionMm}),
    component("STEM","cockpit","segment",midpoint(headAxis,stemEnd),{radiusMm:16,a:headAxis,b:stemEnd},{lengthMm:C.cockpit.stemLengthMm}),
    component("HANDLEBAR","cockpit","cylinder",stemEnd,{radiusMm:12,lengthMm:C.cockpit.barWidthMm,axis:"Y"}),
    component("SADDLE","saddle","box",saddleCenter,{x:245,y:138,z:24},{releaseAuthority:"CONFIGURED_SADDLE_CAD_REQUIRED"}),
    component("CHAINRING","drivetrain","disc",v(n.bb.x,-C.bb.shellWidthMm/2-8,n.bb.z),{radiusMm:C.drivetrain.chainringDiameterMm/2,thicknessMm:4,axis:"Y"},{teeth:C.drivetrain.chainringTeeth}),
    component("CRANK","drivetrain","segment",midpoint(n.bb,n.crankEnd),{radiusMm:6,a:n.bb,b:n.crankEnd}),
    component("UDH","drivetrain","box",v(n.rear.x,-C.axles.rear.widthMm/2+5,n.rear.z),{x:18,y:8,z:34},{standard:"UDH"}),
    component("DI2_BATTERY","routing","cylinder",dtMid,{radiusMm:10,lengthMm:120,axis:"DT"},{serviceEnvelopeMm:20}),
    component("DI2_FD_PORT","routing","cylinder",fdPort,{radiusMm:C.routing.penetrationDiameterMm/2,lengthMm:10,axis:"Y"},{penetrationDiameterMm:C.routing.penetrationDiameterMm,reinforcementRequired:true}),
    component("DI2_RD_PORT","routing","cylinder",rdPort,{radiusMm:C.routing.penetrationDiameterMm/2,lengthMm:10,axis:"Y"},{penetrationDiameterMm:C.routing.penetrationDiameterMm,reinforcementRequired:true}),
    component("FD_PORT_REINFORCEMENT","laminate_reinforcement","cylinder",fdPort,{radiusMm:C.routing.penetrationDiameterMm/2+8,lengthMm:18,axis:"Y"},{localPlyPatchRequired:true}),
    component("RD_PORT_REINFORCEMENT","laminate_reinforcement","cylinder",rdPort,{radiusMm:C.routing.penetrationDiameterMm/2+8,lengthMm:18,axis:"Y"},{localPlyPatchRequired:true}),
    component("FD_SERVICE","service_envelope","box",v(n.bb.x+45,-38,n.bb.z+120),{x:80,y:55,z:140},{purpose:"FD installation/extraction"}),
    component("RD_SERVICE","service_envelope","box",v(n.rear.x+20,-80,n.rear.z-10),{x:120,y:80,z:180},{purpose:"RD/UDH installation/extraction"})
  ];
  return {configuration:C,components,authority:"DEVELOPMENT_ASSEMBLY_ENVELOPE",notes:["Component envelopes support fit/interference development; controlled supplier CAD remains required for release."]};
}
export function assemblyById(assembly,id){return assembly?.components?.find(x=>x.id===id)||null;}

export function buildFrameInterferenceEnvelopes(preview){
  return (preview?.tubes||[]).map(t=>component(
    "FRAME_ENV_"+t.id,"frame_envelope","segment",midpoint(t.a,t.b),
    {radiusMm:Number(t.r||6),a:t.a,b:t.b},
    {source:"LIVE_PREVIEW_ENVELOPE",releaseAuthority:"CONTROLLED_CAD_REQUIRED"}
  ));
}
