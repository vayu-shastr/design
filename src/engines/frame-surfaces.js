import {buildTubeProfile,polygonEngineeringProperties} from "./tube-profile.js";
import {buildK75Loft,radialResampleProfile,loftBlend} from "./tube-loft.js";
import {FRAME_MEMBER_LIBRARY,canonicalMemberId,withMemberSectionOverride} from "./member-profiles.js";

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
  if(points.length===2)return add(points[0],mul(sub(points[1],points[0]),q));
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

function extendPath(points,startMm=0,endMm=0){
  const out=points.map(p=>({...p}));
  if(startMm)out[0]=add(out[0],mul(pathTangent(points,0),-Number(startMm)));
  if(endMm)out[out.length-1]=add(out.at(-1),mul(pathTangent(points,1),Number(endMm)));
  return out;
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
  memberGroup=id,
  path,
  sections,
  continuity="C2",
  ringCount=21,
  pointsPerRing=48,
  twistDeg=0,
  authority="DEVELOPMENT_SURFACE",
  role="MEMBER_SURFACE",
  relatedMembers=[]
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
    schema:"veloxis.frame-member-surface.v2",
    id,
    memberGroup:canonicalMemberId(memberGroup),
    role,
    relatedMembers:relatedMembers.map(canonicalMemberId),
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
      rotationDeg:c.rotationDeg??0,
      authority:c.authority??null
    })),
    sectionAreaEnvelopeMm2:{min:minArea,max:maxArea},
    surfaceAreaMm2,
    vertices,
    indices
  };
}

export function buildJunctionBlendSurface({
  id,
  center,
  radii,
  relatedMembers,
  stacks=12,
  slices=36
}){
  const ringsN=Math.max(6,Math.round(stacks));
  const ptsN=Math.max(20,Math.round(slices));
  const vertices=[],indices=[];
  const rx=Number(radii.x),ry=Number(radii.y),rz=Number(radii.z);
  for(let i=0;i<=ringsN;i++){
    const phi=-Math.PI/2+Math.PI*i/ringsN;
    const cp=Math.cos(phi),sp=Math.sin(phi);
    for(let j=0;j<ptsN;j++){
      const theta=2*Math.PI*j/ptsN;
      const ct=Math.cos(theta),st=Math.sin(theta);
      vertices.push(
        center.x+rx*cp*ct,
        center.y+ry*cp*st,
        center.z+rz*sp
      );
    }
  }
  for(let i=0;i<ringsN;i++){
    for(let j=0;j<ptsN;j++){
      const j2=(j+1)%ptsN;
      const a=i*ptsN+j,b=i*ptsN+j2,c=(i+1)*ptsN+j2,d=(i+1)*ptsN+j;
      indices.push(a,b,c,a,c,d);
    }
  }
  return {
    schema:"veloxis.frame-member-surface.v2",
    id,
    memberGroup:"MONOCOQUE",
    role:"JUNCTION_BLEND",
    relatedMembers:relatedMembers.map(canonicalMemberId),
    authority:"DEVELOPMENT_BLEND_ENVELOPE",
    continuity:"G2_VISUAL_ENVELOPE",
    ringCount:ringsN+1,
    pointsPerRing:ptsN,
    path:[center],
    controls:[],
    sectionAreaEnvelopeMm2:{min:0,max:0},
    surfaceAreaMm2:4*Math.PI*Math.pow((rx*ry)**1.6+(rx*rz)**1.6+(ry*rz)**1.6,1/1.6)/3**(1/1.6),
    vertices,
    indices
  };
}

function asSurfaceFromK75(loft){
  return {
    schema:"veloxis.frame-member-surface.v2",
    id:"DOWN_TUBE",
    memberGroup:"DOWN_TUBE",
    role:"MEMBER_SURFACE",
    relatedMembers:[],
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

function radialHousingJoin(center,toward,radius){
  const d=sub(toward,center);
  const planar=Math.hypot(d.x,d.z);
  if(planar<1e-9)throw new Error("BB member direction is radial-degenerate");
  return {
    x:center.x+d.x/planar*radius,
    y:center.y,
    z:center.z+d.z/planar*radius
  };
}

export function buildT47InternalShell({
  center,
  shellWidthMm=85.5,
  threadNominalDiameterMm=47,
  housingOuterDiameterMm=54,
  segments=72
}){
  const width=Number(shellWidthMm);
  const innerDiameter=Number(threadNominalDiameterMm);
  const outerDiameter=Number(housingOuterDiameterMm);
  if(!(width>0&&innerDiameter>0&&outerDiameter>innerDiameter)){
    throw new Error("T47i shell requires width > 0 and housing OD > thread nominal diameter");
  }
  const count=Math.max(32,Math.min(160,Math.round(Number(segments))));
  const outer=outerDiameter/2,inner=innerDiameter/2,half=width/2;
  const vertices=[];
  for(const [radius,y] of [
    [outer,-half],[outer,half],[inner,-half],[inner,half]
  ]){
    for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2;
      vertices.push(center.x+Math.cos(a)*radius,center.y+y,center.z+Math.sin(a)*radius);
    }
  }
  const at=(ring,i)=>ring*count+(i+count)%count;
  const indices=[];
  for(let i=0;i<count;i++){
    const j=(i+1)%count;
    indices.push(
      at(0,i),at(0,j),at(1,j), at(0,i),at(1,j),at(1,i),
      at(2,i),at(3,j),at(2,j), at(2,i),at(3,i),at(3,j),
      at(0,i),at(2,j),at(0,j), at(0,i),at(2,i),at(2,j),
      at(1,i),at(1,j),at(3,j), at(1,i),at(3,j),at(3,i)
    );
  }
  return {
    schema:"veloxis.bb-component-surface.v1",
    id:"BB_SHELL",
    memberGroup:"BOTTOM_BRACKET",
    role:"BB_COMPONENT",
    relatedMembers:["DOWN_TUBE","SEAT_TUBE","CHAINSTAY"],
    authority:"CONTROLLED_T47I_INTERFACE",
    standard:"T47_INTERNAL",
    shellWidthMm:width,
    threadNominalDiameterMm:innerDiameter,
    threadPitchMm:1,
    housingOuterDiameterMm:outerDiameter,
    housingOuterDiameterStatus:"DEVELOPMENT_UNFROZEN",
    continuity:"CAD_BOOLEAN_REQUIRED",
    ringCount:4,
    pointsPerRing:count,
    path:[p(center,-half),p(center,half)],
    controls:[
      {station:0,outerDiameterMm:outerDiameter,innerThreadNominalDiameterMm:innerDiameter},
      {station:1,outerDiameterMm:outerDiameter,innerThreadNominalDiameterMm:innerDiameter}
    ],
    sectionAreaEnvelopeMm2:{
      min:Math.PI*(outer*outer-inner*inner),
      max:Math.PI*(outer*outer-inner*inner)
    },
    surfaceAreaMm2:2*Math.PI*(outer+inner)*width+2*Math.PI*(outer*outer-inner*inner),
    vertices,
    indices
  };
}

export function buildIntegratedHeadsetBearing({
  id,
  center,
  axis,
  outerDiameterMm,
  innerDiameterMm,
  axialWidthMm,
  interfaceDiameterMm,
  innerChamferDeg,
  outerChamferDeg,
  position,
  segments=72
}){
  const direction=norm(axis);
  const outerDiameter=Number(outerDiameterMm);
  const innerDiameter=Number(innerDiameterMm);
  const width=Number(axialWidthMm);
  if(!(outerDiameter>innerDiameter&&innerDiameter>0&&width>0)){
    throw new Error("Headset bearing requires OD > ID > 0 and positive axial width");
  }
  const count=Math.max(32,Math.min(160,Math.round(Number(segments))));
  const outer=outerDiameter/2,inner=innerDiameter/2,half=width/2;
  const basis=localBasis(direction);
  const vertices=[];
  for(const [radius,offset] of [
    [outer,-half],[outer,half],[inner,-half],[inner,half]
  ]){
    for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2;
      const radial=add(mul(basis.normal,Math.cos(a)*radius),mul(basis.transverse,Math.sin(a)*radius));
      const point=add(add(center,mul(direction,offset)),radial);
      vertices.push(point.x,point.y,point.z);
    }
  }
  const at=(ring,i)=>ring*count+(i+count)%count;
  const indices=[];
  for(let i=0;i<count;i++){
    const j=(i+1)%count;
    indices.push(
      at(0,i),at(0,j),at(1,j), at(0,i),at(1,j),at(1,i),
      at(2,i),at(3,j),at(2,j), at(2,i),at(3,i),at(3,j),
      at(0,i),at(2,j),at(0,j), at(0,i),at(2,i),at(2,j),
      at(1,i),at(1,j),at(3,j), at(1,i),at(3,j),at(3,i)
    );
  }
  return {
    schema:"veloxis.headset-bearing-surface.v1",
    id,
    memberGroup:"HEADSET",
    role:"HEADSET_BEARING",
    position,
    relatedMembers:["HEAD_TUBE","FORK"],
    authority:"DEVELOPMENT_REFERENCE_COMPONENT",
    standardPosition:position,
    outerDiameterMm:outerDiameter,
    innerDiameterMm:innerDiameter,
    axialWidthMm:width,
    interfaceDiameterMm:Number(interfaceDiameterMm),
    innerChamferDeg:Number(innerChamferDeg),
    outerChamferDeg:Number(outerChamferDeg),
    supplierStatus:"UNFROZEN",
    continuity:"INTEGRATED_DROP_IN_SEAT",
    ringCount:4,
    pointsPerRing:count,
    path:[add(center,mul(direction,-half)),add(center,mul(direction,half))],
    controls:[
      {station:0,outerDiameterMm:outerDiameter,innerDiameterMm:innerDiameter},
      {station:1,outerDiameterMm:outerDiameter,innerDiameterMm:innerDiameter}
    ],
    sectionAreaEnvelopeMm2:{
      min:Math.PI*(outer*outer-inner*inner),
      max:Math.PI*(outer*outer-inner*inner)
    },
    surfaceAreaMm2:2*Math.PI*(outer+inner)*width+2*Math.PI*(outer*outer-inner*inner),
    vertices,
    indices
  };
}

function sectionsFor(member,overrides){
  const base=FRAME_MEMBER_LIBRARY[member].sections;
  return withMemberSectionOverride(member,base,overrides?.[member]);
}

export function buildVaeaFrameSurfaces({
  baseline,
  preview,
  downTubeOverride=null,
  memberOverrides={},
  bottomBracket=null,
  headset=null,
  continuity="C2",
  downTubeRingCount=41,
  downTubePoints=72,
  downTubeTwistDeg=0
}){
  const n=preview.nodes;
  const surfaces=[];
  const dtOverride=memberOverrides.DOWN_TUBE||downTubeOverride;
  const bbSpec={
    ...(baseline.bottom_bracket||{}),
    ...(bottomBracket||{})
  };
  const bbWidth=Number(bbSpec.shellWidthMm??bbSpec.shell_width_mm??85.5);
  const bbThread=Number(bbSpec.threadNominalDiameterMm??bbSpec.thread_nominal_diameter_mm??47);
  const bbOuter=Number(bbSpec.housingOuterDiameterMm??bbSpec.housing_outer_diameter_mm??54);
  const bbRadius=bbOuter/2;
  const headsetSpec={
    ...(baseline.headset||{}),
    ...(headset||{})
  };
  const upperBearingOd=Number(headsetSpec.upperBearingOuterDiameterMm??headsetSpec.upper_bearing_outer_diameter_mm??41.8);
  const upperBearingId=Number(headsetSpec.upperBearingInnerDiameterMm??headsetSpec.upper_bearing_inner_diameter_mm??30.15);
  const upperBearingDepth=Number(headsetSpec.upperBearingDepthMm??headsetSpec.upper_bearing_depth_mm??8);
  const upperSteerer=Number(headsetSpec.upperSteererDiameterMm??headsetSpec.upper_steerer_diameter_mm??28.6);
  const lowerBearingOd=Number(headsetSpec.lowerBearingOuterDiameterMm??headsetSpec.lower_bearing_outer_diameter_mm??41.8);
  const lowerBearingId=Number(headsetSpec.lowerBearingInnerDiameterMm??headsetSpec.lower_bearing_inner_diameter_mm??30.15);
  const lowerBearingDepth=Number(headsetSpec.lowerBearingDepthMm??headsetSpec.lower_bearing_depth_mm??8);
  const crownRaceSeat=Number(headsetSpec.crownRaceSeatDiameterMm??headsetSpec.crown_race_seat_diameter_mm??30);
  const forkSteerer=Number(headsetSpec.forkSteererOuterDiameterMm??headsetSpec.fork_steerer_outer_diameter_mm??28.6);
  const dtBbJoin=radialHousingJoin(n.bb,n.junction,bbRadius);
  const stBbJoin=radialHousingJoin(n.bb,n.seatTop,bbRadius);

  const dt=buildK75Loft({
    baseline,
    start:dtBbJoin,
    end:n.junction,
    continuity,
    ringCount:downTubeRingCount,
    pointsPerRing:downTubePoints,
    twistDeg:downTubeTwistDeg,
    override:dtOverride
  });
  surfaces.push(asSurfaceFromK75(dt));

  surfaces.push(buildMemberSurface({
    id:"TOP_TUBE",memberGroup:"TOP_TUBE",
    path:extendPath([n.seatTop,n.headTop],18,22),
    continuity:"C2",
    sections:sectionsFor("TOP_TUBE",memberOverrides)
  }));

  surfaces.push(buildMemberSurface({
    id:"SEAT_TUBE",memberGroup:"SEAT_TUBE",
    path:extendPath([stBbJoin,n.seatTop],0,24),
    continuity:"C2",
    sections:sectionsFor("SEAT_TUBE",memberOverrides)
  }));

  surfaces.push(buildMemberSurface({
    id:"HEAD_TUBE",memberGroup:"HEAD_TUBE",
    path:[n.headBottom,n.headTop],
    continuity:"C2",
    sections:sectionsFor("HEAD_TUBE",memberOverrides)
  }));

  const headAxis=norm(sub(n.headTop,n.headBottom));
  const upperBearingCenter=add(n.headTop,mul(headAxis,-upperBearingDepth/2));
  const lowerBearingCenter=add(n.headBottom,mul(headAxis,lowerBearingDepth/2));
  surfaces.push(buildIntegratedHeadsetBearing({
    id:"HEADSET_UPPER_BEARING",
    center:upperBearingCenter,
    axis:headAxis,
    outerDiameterMm:upperBearingOd,
    innerDiameterMm:upperBearingId,
    axialWidthMm:upperBearingDepth,
    interfaceDiameterMm:upperSteerer,
    innerChamferDeg:Number(headsetSpec.upperInnerChamferDeg??headsetSpec.upper_inner_chamfer_deg??36),
    outerChamferDeg:Number(headsetSpec.upperOuterChamferDeg??headsetSpec.upper_outer_chamfer_deg??45),
    position:"UPPER"
  }));
  surfaces.push(buildIntegratedHeadsetBearing({
    id:"HEADSET_LOWER_BEARING",
    center:lowerBearingCenter,
    axis:headAxis,
    outerDiameterMm:lowerBearingOd,
    innerDiameterMm:lowerBearingId,
    axialWidthMm:lowerBearingDepth,
    interfaceDiameterMm:crownRaceSeat,
    innerChamferDeg:Number(headsetSpec.lowerInnerChamferDeg??headsetSpec.lower_inner_chamfer_deg??36),
    outerChamferDeg:Number(headsetSpec.lowerOuterChamferDeg??headsetSpec.lower_outer_chamfer_deg??45),
    position:"LOWER"
  }));

  surfaces.push(buildMemberSurface({
    id:"FORK_STEERER",memberGroup:"FORK",
    path:[add(n.headBottom,mul(headAxis,-18)),add(n.headTop,mul(headAxis,65))],
    continuity:"C2",ringCount:25,pointsPerRing:48,
    authority:"DEVELOPMENT_FORK_STEERER_ENVELOPE",
    role:"FORK_STEERER_COMPONENT",
    relatedMembers:["HEAD_TUBE","HEADSET"],
    sections:[
      {station:0,family:"ELLIPSE",chord:crownRaceSeat,thickness:crownRaceSeat,lambda:1,exponent:2},
      {station:.06,family:"ELLIPSE",chord:crownRaceSeat,thickness:crownRaceSeat,lambda:1,exponent:2},
      {station:.11,family:"ELLIPSE",chord:forkSteerer,thickness:forkSteerer,lambda:1,exponent:2},
      {station:1,family:"ELLIPSE",chord:forkSteerer,thickness:forkSteerer,lambda:1,exponent:2}
    ]
  }));

  const rearLeft=p(n.rear,-64),rearRight=p(n.rear,64);
  const bbLeft=p(n.bb,-bbWidth/2),bbRight=p(n.bb,bbWidth/2);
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
      id,memberGroup:"CHAINSTAY",path:extendPath(path,10,0),
      continuity:"C2",ringCount:25,pointsPerRing:40,
      sections:sectionsFor("CHAINSTAY",memberOverrides)
    }));
  }

  for(const [id,path] of [
    ["SEATSTAY_L",[rearLeft,seatMidLeft,seatLeft]],
    ["SEATSTAY_R",[rearRight,seatMidRight,seatRight]]
  ]){
    surfaces.push(buildMemberSurface({
      id,memberGroup:"SEATSTAY",path:extendPath(path,10,18),
      continuity:"C2",ringCount:25,pointsPerRing:40,
      sections:sectionsFor("SEATSTAY",memberOverrides)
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
      id,memberGroup:"FORK",path:extendPath(path,16,12),
      continuity:"C2",ringCount:31,pointsPerRing:44,
      sections:sectionsFor("FORK",memberOverrides)
    }));
  }

  surfaces.push(buildMemberSurface({
    id:"FORK_CROWN",memberGroup:"FORK",
    path:extendPath([crownLeft,crownRight],10,10),
    continuity:"C1",ringCount:13,pointsPerRing:40,
    sections:[
      {station:0,family:"SUPERELLIPSE",chord:26,thickness:19,exponent:2.8},
      {station:.5,family:"SUPERELLIPSE",chord:34,thickness:22,exponent:2.9},
      {station:1,family:"SUPERELLIPSE",chord:26,thickness:19,exponent:2.8}
    ]
  }));

  surfaces.push(buildT47InternalShell({
    center:n.bb,
    shellWidthMm:bbWidth,
    threadNominalDiameterMm:bbThread,
    housingOuterDiameterMm:bbOuter
  }));

  const seatAxis=norm(sub(n.seatTop,n.bb));
  surfaces.push(buildMemberSurface({
    id:"SEATPOST",memberGroup:"SEATPOST",
    path:[add(n.seatTop,mul(seatAxis,-95)),add(n.seatTop,mul(seatAxis,180))],
    continuity:"C1",ringCount:17,pointsPerRing:40,
    authority:"COMPONENT_ENVELOPE",
    sections:sectionsFor("SEATPOST",memberOverrides)
  }));

  const headLower={
    x:(n.headBottom.x+n.junction.x)/2,
    y:(n.headBottom.y+n.junction.y)/2,
    z:(n.headBottom.z+n.junction.z)/2
  };
  for(const blend of [
    {id:"MONOCOQUE_BB_BLEND",center:n.bb,radii:{x:55,y:48,z:43},relatedMembers:["DOWN_TUBE","SEAT_TUBE","CHAINSTAY"]},
    {id:"MONOCOQUE_SEAT_CLUSTER",center:n.seatTop,radii:{x:38,y:29,z:40},relatedMembers:["TOP_TUBE","SEAT_TUBE","SEATSTAY"]},
    {id:"MONOCOQUE_DSS_CLUSTER",center:n.seatstayAttach,radii:{x:29,y:31,z:34},relatedMembers:["SEAT_TUBE","SEATSTAY"]},
    {id:"MONOCOQUE_HEAD_LOWER",center:headLower,radii:{x:46,y:32,z:51},relatedMembers:["DOWN_TUBE","HEAD_TUBE","FORK"]},
    {id:"MONOCOQUE_HEAD_UPPER",center:n.headTop,radii:{x:39,y:30,z:37},relatedMembers:["TOP_TUBE","HEAD_TUBE"]},
    {id:"MONOCOQUE_REAR_L",center:rearLeft,radii:{x:22,y:18,z:21},relatedMembers:["CHAINSTAY","SEATSTAY"]},
    {id:"MONOCOQUE_REAR_R",center:rearRight,radii:{x:22,y:18,z:21},relatedMembers:["CHAINSTAY","SEATSTAY"]}
  ])surfaces.push(buildJunctionBlendSurface(blend));

  return {
    schema:"veloxis.vaea-frame-surfaces.v2",
    status:"DEVELOPMENT_NOT_RELEASED",
    authorityNote:"The cyan model is a continuous visual development envelope. Exact monocoque B-rep closure is supplied only by the matching frame/fork/seatpost STEP assembly.",
    jointStrategy:"extended member lofts plus overlapping G2 visual junction envelopes",
    exactCadSource:"MATCHING_FRAME_FORK_SEATPOST_STEP_REQUIRED",
    architecture:{
      id:"VAEA_DEVELOPMENT_ARCHITECTURE",
      authority:"DEVELOPMENT_NOT_RELEASED",
      downTube:"K75 / KVF ~3.5:1 controlled station family",
      topTube:"3.2:1 aero superellipse development surface",
      seatTube:"3.0:1 KVF development surface",
      seatstay:"DSS+ dropped-seatstay development architecture",
      seatstayDropMm:Number(preview.dimensions?.seatstayDropMm||0),
      bottomBracket:{
        standard:"T47_INTERNAL",
        shellWidthMm:bbWidth,
        threadNominalDiameterMm:bbThread,
        threadPitchMm:1,
        housingOuterDiameterMm:bbOuter,
        housingOuterDiameterStatus:"DEVELOPMENT_UNFROZEN",
        memberTermination:"DT/ST stop on radial housing envelope; chainstays stop on shell faces",
        exactClosure:"CAD_BOOLEAN_AND_G2_BLEND_REQUIRED"
      },
      headset:{
        standard:"IS42/28.6 | IS42/30",
        type:"INTEGRATED_STRAIGHT_1_1_8",
        upperBearing:{outerDiameterMm:upperBearingOd,innerDiameterMm:upperBearingId,depthMm:upperBearingDepth,steererInterfaceMm:upperSteerer},
        lowerBearing:{outerDiameterMm:lowerBearingOd,innerDiameterMm:lowerBearingId,depthMm:lowerBearingDepth,crownRaceSeatMm:crownRaceSeat},
        forkSteerer:{outerDiameterMm:forkSteerer,form:"STRAIGHT",source:"SUPPLIED_STEP_RADIUS_14.3_MM"},
        supplierStatus:"UNFROZEN",
        frameSeats:"VISIBLE_DEVELOPMENT_REFERENCE",
        exactClosure:"SUPPLIER_DRAWING_AND_NATIVE_CAD_SEAT_VALIDATION_REQUIRED"
      }
    },
    surfaces
  };
}
