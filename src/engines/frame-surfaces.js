import {buildTubeProfile,polygonEngineeringProperties} from "./tube-profile.js";
import {buildK75Loft,radialResampleProfile,loftBlend} from "./tube-loft.js";

const clamp01=v=>Math.max(0,Math.min(1,Number(v)));
const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mul=(a,s)=>({x:a.x*s,y:a.y*s,z:a.z*s});
const len=a=>Math.hypot(a.x,a.y,a.z);
const norm=a=>{const l=len(a);if(l<1e-9)throw new Error("zero-length vector");return mul(a,1/l);};
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const triArea=(a,b,c)=>.5*len(cross(sub(b,a),sub(c,a)));

function pathPoint(points,t){
  const q=clamp01(t);
  if(points.length===2){
    return add(points[0],mul(sub(points[1],points[0]),q));
  }
  if(points.length===3){
    const a=(1-q)*(1-q),b=2*(1-q)*q,c=q*q;
    return add(add(mul(points[0],a),mul(points[1],b)),mul(points[2],c));
  }
  if(points.length===4){
    const a=(1-q)**3,b=3*(1-q)**2*q,c=3*(1-q)*q*q,d=q**3;
    return add(add(mul(points[0],a),mul(points[1],b)),add(mul(points[2],c),mul(points[3],d)));
  }
  throw new Error("surface path requires 2-4 control points");
}

function pathTangent(points,t){
  const q=clamp01(t);
  if(points.length===2)return norm(sub(points[1],points[0]));
  if(points.length===3){
    const a=mul(sub(points[1],points[0]),2*(1-q));
    const b=mul(sub(points[2],points[1]),2*q);
    return norm(add(a,b));
  }
  if(points.length===4){
    const a=mul(sub(points[1],points[0]),3*(1-q)*(1-q));
    const b=mul(sub(points[2],points[1]),6*(1-q)*q);
    const c=mul(sub(points[3],points[2]),3*q*q);
    return norm(add(add(a,b),c));
  }
  throw new Error("surface path requires 2-4 control points");
}

function sectionProfile(spec,samples){
  return buildTubeProfile({
    family:spec.family||"ELLIPSE",
    chord:Number(spec.chord),
    thickness:Number(spec.thickness),
    lambda:Number(spec.lambda??.75),
    exponent:Number(spec.exponent??2.5),
    rotationDeg:Number(spec.rotationDeg??0),
    samples
  });
}

function prepareSections(sections,pointsPerRing){
  if(!Array.isArray(sections)||sections.length<2)throw new Error("surface requires at least two section controls");
  return sections
    .map(s=>({
      ...s,
      station:clamp01(s.station),
      radial:radialResampleProfile(sectionProfile(s,Math.max(160,pointsPerRing*2)),pointsPerRing)
    }))
    .sort((a,b)=>a.station-b.station);
}

function sectionAt(controls,t,continuity){
  if(t<=controls[0].station)return controls[0].radial.map(p=>({...p}));
  if(t>=controls.at(-1).station)return controls.at(-1).radial.map(p=>({...p}));
  for(let i=0;i<controls.length-1;i++){
    const a=controls[i],b=controls[i+1];
    if(t>=a.station&&t<=b.station){
      const raw=(t-a.station)/(b.station-a.station);
      const q=loftBlend(raw,continuity);
      return a.radial.map((p,j)=>({
        x:p.x+(b.radial[j].x-p.x)*q,
        y:p.y+(b.radial[j].y-p.y)*q
      }));
    }
  }
  throw new Error("section interpolation failed");
}

function localBasis(tangent){
  const helper=Math.abs(tangent.y)<.88?{x:0,y:1,z:0}:{x:0,y:0,z:1};
  const normal=norm(cross(tangent,helper));
  const transverse=norm(cross(normal,tangent));
  return {normal,transverse};
}

function rotateBasis(basis,tangent,angleDeg){
  const a=Number(angleDeg||0)*Math.PI/180;
  if(Math.abs(a)<1e-12)return basis;
  const ca=Math.cos(a),sa=Math.sin(a);
  return {
    normal:add(mul(basis.normal,ca),mul(basis.transverse,sa)),
    transverse:add(mul(basis.transverse,ca),mul(basis.normal,-sa)),
    tangent
  };
}

export function buildMemberSurface({
  id,
  path,
  sections,
  continuity="C2",
  ringCount=21,
  pointsPerRing=48,
  twistDeg=0,
  authority="DEVELOPMENT_SURFACE"
}){
  const ringsN=Math.max(3,Math.min(160,Math.round(Number(ringCount))));
  const ptsN=Math.max(24,Math.min(160,Math.round(Number(pointsPerRing))));
  const controls=prepareSections(sections,ptsN);
  const vertices=[],rings=[];
  let surfaceAreaMm2=0,minArea=Infinity,maxArea=-Infinity;

  for(let i=0;i<ringsN;i++){
    const t=i/(ringsN-1);
    const center=pathPoint(path,t);
    const tangent=pathTangent(path,t);
    const basis=rotateBasis(localBasis(tangent),tangent,Number(twistDeg||0)*loftBlend(t,continuity));
    const raw=sectionAt(controls,t,continuity);
    const props=polygonEngineeringProperties(raw);
    const centered=raw.map(p=>({x:p.x-props.centroid.x,y:p.y-props.centroid.y}));
    const centredProps=polygonEngineeringProperties(centered);
    minArea=Math.min(minArea,centredProps.area);maxArea=Math.max(maxArea,centredProps.area);
    const ring=[];
    for(const p of centered){
      const point=add(center,add(mul(basis.normal,p.x),mul(basis.transverse,p.y)));
      ring.push(point);
      vertices.push(point.x,point.y,point.z);
    }
    rings.push({station:t,center,tangent,points:ring,areaMm2:centredProps.area});
  }

  const indices=[];
  for(let i=0;i<ringsN-1;i++){
    for(let j=0;j<ptsN;j++){
      const j2=(j+1)%ptsN;
      const a=i*ptsN+j,b=i*ptsN+j2,c=(i+1)*ptsN+j2,d=(i+1)*ptsN+j;
      indices.push(a,b,c,a,c,d);
      const A=rings[i].points[j],B=rings[i].points[j2],C=rings[i+1].points[j2],D=rings[i+1].points[j];
      surfaceAreaMm2+=triArea(A,B,C)+triArea(A,C,D);
    }
  }

  return {
    schema:"veloxis.frame-member-surface.v1",
    id,
    authority,
    continuity,
    ringCount:ringsN,
    pointsPerRing:ptsN,
    path,
    controls:controls.map(c=>({
      station:c.station,
      family:c.family||"ELLIPSE",
      chordMm:Number(c.chord),
      thicknessMm:Number(c.thickness),
      lambda:c.lambda??null,
      exponent:c.exponent??null,
      rotationDeg:c.rotationDeg??0
    })),
    sectionAreaEnvelopeMm2:{min:minArea,max:maxArea},
    surfaceAreaMm2,
    vertices,
    indices
  };
}

function asSurfaceFromK75(loft){
  return {
    schema:"veloxis.frame-member-surface.v1",
    id:"DOWN_TUBE",
    authority:loft.authorityMatch?"CONTROLLED_K75_SURFACE":"DEVELOPMENT_OVERRIDE",
    continuity:loft.continuity,
    ringCount:loft.ringCount,
    pointsPerRing:loft.pointsPerRing,
    path:[loft.path.start,loft.path.end],
    controls:loft.controls,
    sectionAreaEnvelopeMm2:{min:loft.sectionEnvelope.minAreaMm2,max:loft.sectionEnvelope.maxAreaMm2},
    surfaceAreaMm2:loft.surfaceAreaMm2,
    vertices:loft.vertices,
    indices:loft.indices
  };
}

function p(node,y=0){return {x:node.x,y:node.y+y,z:node.z};}

export function buildVaeaFrameSurfaces({
  baseline,
  preview,
  downTubeOverride=null,
  continuity="C2",
  downTubeRingCount=41,
  downTubePoints=72,
  downTubeTwistDeg=0
}){
  const n=preview.nodes;
  const surfaces=[];

  const dt=buildK75Loft({
    baseline,
    start:n.bb,
    end:n.junction,
    continuity,
    ringCount:downTubeRingCount,
    pointsPerRing:downTubePoints,
    twistDeg:downTubeTwistDeg,
    override:downTubeOverride
  });
  surfaces.push(asSurfaceFromK75(dt));

  surfaces.push(buildMemberSurface({
    id:"TOP_TUBE",
    path:[n.seatTop,n.headTop],
    continuity:"C2",
    sections:[
      {station:0,family:"SUPERELLIPSE",chord:70.4,thickness:22,exponent:2.7},
      {station:1,family:"SUPERELLIPSE",chord:80,thickness:25,exponent:2.8}
    ]
  }));

  surfaces.push(buildMemberSurface({
    id:"SEAT_TUBE",
    path:[n.bb,n.seatTop],
    continuity:"C2",
    sections:[
      {station:0,family:"KAMM_NACA",chord:84,thickness:28,lambda:.75},
      {station:1,family:"KAMM_NACA",chord:66,thickness:22,lambda:.75}
    ]
  }));

  surfaces.push(buildMemberSurface({
    id:"HEAD_TUBE",
    path:[n.headBottom,n.headTop],
    continuity:"C2",
    sections:[
      {station:0,family:"ELLIPSE",chord:50,thickness:46},
      {station:1,family:"ELLIPSE",chord:48,thickness:44}
    ]
  }));

  const rearLeft=p(n.rear,-64),rearRight=p(n.rear,64);
  const bbLeft=p(n.bb,-37),bbRight=p(n.bb,37);
  const seatLeft=p(n.seatstayAttach,-16),seatRight=p(n.seatstayAttach,16);
  const chainMidLeft={x:(rearLeft.x+bbLeft.x)/2,y:-48,z:(rearLeft.z+bbLeft.z)/2-8};
  const chainMidRight={x:(rearRight.x+bbRight.x)/2,y:48,z:(rearRight.z+bbRight.z)/2-8};
  const seatMidLeft={x:(rearLeft.x+seatLeft.x)/2+16,y:-39,z:(rearLeft.z+seatLeft.z)/2+8};
  const seatMidRight={x:(rearRight.x+seatRight.x)/2+16,y:39,z:(rearRight.z+seatRight.z)/2+8};

  for(const [id,path] of [
    ["CHAINSTAY_L",[rearLeft,chainMidLeft,bbLeft]],
    ["CHAINSTAY_R",[rearRight,chainMidRight,bbRight]]
  ]){
    surfaces.push(buildMemberSurface({
      id,path,continuity:"C2",ringCount:25,pointsPerRing:40,
      sections:[
        {station:0,family:"SUPERELLIPSE",chord:17,thickness:11,exponent:2.6},
        {station:1,family:"SUPERELLIPSE",chord:25,thickness:16,exponent:2.8}
      ]
    }));
  }

  for(const [id,path] of [
    ["SEATSTAY_L",[rearLeft,seatMidLeft,seatLeft]],
    ["SEATSTAY_R",[rearRight,seatMidRight,seatRight]]
  ]){
    surfaces.push(buildMemberSurface({
      id,path,continuity:"C2",ringCount:25,pointsPerRing:40,
      sections:[
        {station:0,family:"SUPERELLIPSE",chord:14,thickness:9,exponent:2.5},
        {station:1,family:"SUPERELLIPSE",chord:20,thickness:12,exponent:2.7}
      ]
    }));
  }

  const crownLeft=p(n.headBottom,-24),crownRight=p(n.headBottom,24);
  const forkMidLeft=p(n.forkMid,-36),forkMidRight=p(n.forkMid,36);
  const frontLeft=p(n.front,-50),frontRight=p(n.front,50);

  for(const [id,path] of [
    ["FORK_BLADE_L",[crownLeft,forkMidLeft,frontLeft]],
    ["FORK_BLADE_R",[crownRight,forkMidRight,frontRight]]
  ]){
    surfaces.push(buildMemberSurface({
      id,path,continuity:"C2",ringCount:31,pointsPerRing:44,
      sections:[
        {station:0,family:"SUPERELLIPSE",chord:30,thickness:17,exponent:2.7},
        {station:.6,family:"SUPERELLIPSE",chord:24,thickness:14,exponent:2.6},
        {station:1,family:"SUPERELLIPSE",chord:18,thickness:11,exponent:2.5}
      ]
    }));
  }

  surfaces.push(buildMemberSurface({
    id:"FORK_CROWN",
    path:[crownLeft,crownRight],
    continuity:"C1",ringCount:13,pointsPerRing:40,
    sections:[
      {station:0,family:"SUPERELLIPSE",chord:26,thickness:19,exponent:2.8},
      {station:.5,family:"SUPERELLIPSE",chord:34,thickness:22,exponent:2.9},
      {station:1,family:"SUPERELLIPSE",chord:26,thickness:19,exponent:2.8}
    ]
  }));

  surfaces.push(buildMemberSurface({
    id:"BB_SHELL",
    path:[p(n.bb,-42.75),p(n.bb,42.75)],
    continuity:"C1",ringCount:9,pointsPerRing:48,
    sections:[
      {station:0,family:"ELLIPSE",chord:48,thickness:48},
      {station:1,family:"ELLIPSE",chord:48,thickness:48}
    ]
  }));

  return {
    schema:"veloxis.vaea-frame-surfaces.v1",
    status:"DEVELOPMENT_NOT_RELEASED",
    authorityNote:"DOWN_TUBE may reproduce controlled K75 stations. TT 3.2:1, ST 3.0:1 KVF and DSS+ are development architecture surfaces until separately governed by VEDM.",
    architecture:{
      id:"VAEA_DEVELOPMENT_ARCHITECTURE",
      authority:"DEVELOPMENT_NOT_RELEASED",
      downTube:"K75 / KVF ~3.5:1 controlled station family",
      topTube:"3.2:1 aero superellipse development surface",
      seatTube:"3.0:1 KVF development surface",
      seatstay:"DSS+ dropped-seatstay development architecture",
      seatstayDropMm:Number(preview.dimensions?.seatstayDropMm||0)
    },
    surfaces
  };
}
