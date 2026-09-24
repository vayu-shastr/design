const d2r=d=>d*Math.PI/180;

export const EDITABLE_DATUMS=[
  {id:"rear",label:"Rear axle"},
  {id:"front",label:"Front axle"},
  {id:"bb",label:"BB centre"},
  {id:"seatTop",label:"Seat-tube top"},
  {id:"headTop",label:"Head-tube top"},
  {id:"headBottom",label:"Head-tube lower"},
  {id:"seatstayAttach",label:"DSS+ seatstay attach"},
  {id:"forkMid",label:"Fork development control"}
];

function positiveRoot(a,b,c){
  const d=b*b-4*a*c;
  if(d<0)return null;
  const r1=(-b+Math.sqrt(d))/(2*a),r2=(-b-Math.sqrt(d))/(2*a);
  const roots=[r1,r2].filter(v=>Number.isFinite(v)&&v>0).sort((x,y)=>x-y);
  return roots.at(-1)??null;
}

function offset(node,delta){
  const d=delta||{};
  return {
    x:node.x+Number(d.x||0),
    y:node.y+Number(d.y||0),
    z:node.z+Number(d.z||0)
  };
}

function unitFromTo(a,b){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
  const l=Math.hypot(x,y,z);
  if(l<1e-9)return {x:0,y:0,z:0};
  return {x:x/l,y:y/l,z:z/l};
}

export function computePreviewGeometry({size,inputs}){
  const overrides=inputs.datumOverrides||{};
  const wheelRadius=622/2+Number(inputs.tyre.inflatedHeight);

  const rearBase={x:0,y:0,z:wheelRadius};
  const rearCentreX=Math.sqrt(Math.max(0,inputs.chainstay**2-inputs.bbDrop**2));
  const bbBase={x:rearCentreX,y:0,z:wheelRadius-inputs.bbDrop};
  const frontBase={x:inputs.wheelbase,y:0,z:wheelRadius};

  const rear=offset(rearBase,overrides.rear);
  const bb=offset(bbBase,overrides.bb);
  const front=offset(frontBase,overrides.front);

  const haDeg=Number(inputs.headAngleDeg??size.ha);
  const ha=d2r(haDeg),sa=d2r(size.sa);
  const headTopBase={x:bbBase.x+size.reach,y:0,z:bbBase.z+size.stack};
  const headBottomBase={
    x:headTopBase.x+size.ht*Math.cos(ha),
    y:0,
    z:headTopBase.z-size.ht*Math.sin(ha)
  };
  const headTop=offset(headTopBase,overrides.headTop);
  const headBottom=offset(headBottomBase,overrides.headBottom);

  const seatDir={x:-Math.cos(sa),y:0,z:Math.sin(sa)};
  const requestedSeatTube=Number(inputs.seatTubeLength);
  const requestedSeatstay=Number(inputs.seatstay);
  let seatTubeLength;
  if(Number.isFinite(requestedSeatTube)&&requestedSeatTube>0){
    seatTubeLength=requestedSeatTube;
  }else if(Number.isFinite(requestedSeatstay)&&requestedSeatstay>0){
    const dx=bbBase.x-rearBase.x,dy=bbBase.y-rearBase.y,dz=bbBase.z-rearBase.z;
    const b=2*(dx*seatDir.x+dy*seatDir.y+dz*seatDir.z);
    const c=dx*dx+dy*dy+dz*dz-requestedSeatstay*requestedSeatstay;
    const solved=positiveRoot(1,b,c);
    seatTubeLength=Number.isFinite(solved)&&solved>0?solved:Number(size.seat_tube||500);
  }else{
    seatTubeLength=Number(size.seat_tube||500);
  }
  const seatTopBase={
    x:bbBase.x+seatDir.x*seatTubeLength,
    y:0,
    z:bbBase.z+seatDir.z*seatTubeLength
  };
  const seatTop=offset(seatTopBase,overrides.seatTop);

  const dropRequested=Math.max(0,Number(inputs.seatstayDropMm||0));
  const liveSeatTubeLength=Math.hypot(seatTop.x-bb.x,seatTop.y-bb.y,seatTop.z-bb.z);
  const seatstayDropMm=Math.min(dropRequested,Math.max(0,liveSeatTubeLength*.75));
  const downSeatTube=unitFromTo(seatTop,bb);
  const seatstayAttachBase={
    x:seatTop.x+downSeatTube.x*seatstayDropMm,
    y:seatTop.y+downSeatTube.y*seatstayDropMm,
    z:seatTop.z+downSeatTube.z*seatstayDropMm
  };
  const seatstayAttach=offset(seatstayAttachBase,overrides.seatstayAttach);
  const seatstayLength=Math.hypot(
    seatstayAttach.x-rear.x,
    seatstayAttach.y-rear.y,
    seatstayAttach.z-rear.z
  );

  const junction={
    x:headBottom.x+Number(inputs.junctionDeltaX||0),
    y:headBottom.y+Number(inputs.junctionDeltaY||0),
    z:headBottom.z+Number(inputs.junctionDeltaZ||0)
  };

  const crankAngle=d2r(-62);
  const crankEnd={
    x:bb.x+inputs.crankLength*Math.cos(crankAngle),
    y:bb.y,
    z:bb.z+inputs.crankLength*Math.sin(crankAngle)
  };

  const forkMidBase={
    x:headBottom.x+(front.x-headBottom.x)*.56,
    y:headBottom.y+(front.y-headBottom.y)*.56,
    z:headBottom.z+(front.z-headBottom.z)*.56
  };
  const offsetDelta=Number(inputs.forkOffset)-Number(size.fork_offset);
  const normal={x:Math.sin(ha),z:-Math.cos(ha)};
  const forkMid=offset({
    x:forkMidBase.x+normal.x*offsetDelta*1.4,
    y:forkMidBase.y,
    z:forkMidBase.z+normal.z*offsetDelta*1.4
  },overrides.forkMid);

  return {
    wheelRadius,
    nodes:{rear,front,bb,headTop,headBottom,seatTop,seatstayAttach,junction,crankEnd,forkMid},
    tubes:[
      {id:"CHAINSTAY",a:rear,b:bb,r:8},
      {id:"SEATSTAY",a:rear,b:seatstayAttach,r:6},
      {id:"SEAT_TUBE",a:bb,b:seatTop,r:14},
      {id:"TOP_TUBE",a:seatTop,b:headTop,r:13},
      {id:"DOWN_TUBE",a:bb,b:junction,r:18},
      {id:"HEAD_TUBE",a:headBottom,b:headTop,r:19},
      {id:"FORK_UPPER",a:headBottom,b:forkMid,r:10},
      {id:"FORK_LOWER",a:forkMid,b:front,r:8}
    ],
    dimensions:{
      wheelbase:inputs.wheelbase,
      bbDrop:inputs.bbDrop,
      chainstay:inputs.chainstay,
      seatstay:seatstayLength,
      seatTubeLength,
      crank:inputs.crankLength,
      forkOffset:inputs.forkOffset,
      headAngleDeg:haDeg,
      seatstayDropMm,
      junctionDeltaX:inputs.junctionDeltaX||0,
      junctionDeltaY:inputs.junctionDeltaY||0,
      junctionDeltaZ:inputs.junctionDeltaZ||0,
      datumOverrides:JSON.parse(JSON.stringify(overrides))
    }
  };
}
