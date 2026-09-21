const d2r=d=>d*Math.PI/180;

function positiveRoot(a,b,c){
  const d=b*b-4*a*c;
  if(d<0)return null;
  const r1=(-b+Math.sqrt(d))/(2*a),r2=(-b-Math.sqrt(d))/(2*a);
  const roots=[r1,r2].filter(v=>Number.isFinite(v)&&v>0).sort((x,y)=>x-y);
  return roots.at(-1)??null;
}

export function computePreviewGeometry({size,inputs}){
  const wheelRadius=622/2+Number(inputs.tyre.inflatedHeight);
  const rear={x:0,y:0,z:wheelRadius};
  const rearCentreX=Math.sqrt(Math.max(0,inputs.chainstay**2-inputs.bbDrop**2));
  const bb={x:rearCentreX,y:0,z:wheelRadius-inputs.bbDrop};
  const front={x:inputs.wheelbase,y:0,z:wheelRadius};

  const haDeg=Number(inputs.headAngleDeg??size.ha);
  const ha=d2r(haDeg),sa=d2r(size.sa);
  const headTop={x:bb.x+size.reach,y:0,z:bb.z+size.stack};
  // Bicycle head angle is measured from the ground. With +X forward and +Z up,
  // the head tube must lean rearward as it rises: the lower end is therefore
  // forward (+X) of the upper end.
  const headBottom={
    x:headTop.x+size.ht*Math.cos(ha),
    y:0,
    z:headTop.z-size.ht*Math.sin(ha)
  };

  const seatDir={x:-Math.cos(sa),y:0,z:Math.sin(sa)};
  const rel={x:bb.x-rear.x,z:bb.z-rear.z};
  const b=2*(rel.x*seatDir.x+rel.z*seatDir.z);
  const c=rel.x*rel.x+rel.z*rel.z-inputs.seatstay**2;
  const seatTubeLength=positiveRoot(1,b,c)??(size.seat_tube||500);
  const seatTop={x:bb.x+seatDir.x*seatTubeLength,y:0,z:bb.z+seatDir.z*seatTubeLength};

  const junction={
    x:headBottom.x+Number(inputs.junctionDeltaX||0),
    y:Number(inputs.junctionDeltaY||0),
    z:headBottom.z+Number(inputs.junctionDeltaZ||0)
  };

  const crankAngle=d2r(-62);
  const crankEnd={
    x:bb.x+inputs.crankLength*Math.cos(crankAngle),
    y:0,
    z:bb.z+inputs.crankLength*Math.sin(crankAngle)
  };

  const forkMidBase={
    x:headBottom.x+(front.x-headBottom.x)*.56,
    y:0,
    z:headBottom.z+(front.z-headBottom.z)*.56
  };
  const offsetDelta=Number(inputs.forkOffset)-Number(size.fork_offset);
  const normal={x:Math.sin(ha),z:-Math.cos(ha)};
  const forkMid={
    x:forkMidBase.x+normal.x*offsetDelta*1.4,
    y:0,
    z:forkMidBase.z+normal.z*offsetDelta*1.4
  };

  return {
    wheelRadius,
    nodes:{rear,front,bb,headTop,headBottom,seatTop,junction,crankEnd,forkMid},
    tubes:[
      {id:"CHAINSTAY",a:rear,b:bb,r:8},
      {id:"SEATSTAY",a:rear,b:seatTop,r:6},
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
      seatstay:inputs.seatstay,
      crank:inputs.crankLength,
      forkOffset:inputs.forkOffset,
      headAngleDeg:haDeg,
      junctionDeltaX:inputs.junctionDeltaX||0,
      junctionDeltaY:inputs.junctionDeltaY||0,
      junctionDeltaZ:inputs.junctionDeltaZ||0
    }
  };
}
