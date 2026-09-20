import {buildKammTailProfile} from "./kammtail.js";

function finiteNumber(value,name){
  const n=Number(value);
  if(!Number.isFinite(n))throw new Error(`${name} must be finite`);
  return n;
}
function positive(value,name){
  const n=finiteNumber(value,name);
  if(n<=0)throw new Error(`${name} must be > 0`);
  return n;
}
function normalizeClosedPoints(points){
  if(!Array.isArray(points)||points.length<3)throw new Error("profile requires at least three points");
  const clean=points.map(p=>({x:finiteNumber(p.x,"point.x"),y:finiteNumber(p.y,"point.y")}));
  let signed=0;
  for(let i=0;i<clean.length;i++){
    const a=clean[i],b=clean[(i+1)%clean.length];
    signed+=a.x*b.y-b.x*a.y;
  }
  if(Math.abs(signed)<1e-9)throw new Error("profile area is zero");
  return signed<0?clean.reverse():clean;
}
export function polygonEngineeringProperties(inputPoints){
  const points=normalizeClosedPoints(inputPoints);
  let crossSum=0,cxNum=0,cyNum=0,ix0=0,iy0=0,ixy0=0,perimeter=0;
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    const cross=a.x*b.y-b.x*a.y;
    crossSum+=cross;
    cxNum+=(a.x+b.x)*cross;
    cyNum+=(a.y+b.y)*cross;
    ix0+=(a.y*a.y+a.y*b.y+b.y*b.y)*cross;
    iy0+=(a.x*a.x+a.x*b.x+b.x*b.x)*cross;
    ixy0+=(2*a.x*a.y+a.x*b.y+b.x*a.y+2*b.x*b.y)*cross;
    perimeter+=Math.hypot(b.x-a.x,b.y-a.y);
    minX=Math.min(minX,a.x);maxX=Math.max(maxX,a.x);
    minY=Math.min(minY,a.y);maxY=Math.max(maxY,a.y);
  }
  const area=crossSum/2;
  const centroid={x:cxNum/(6*area),y:cyNum/(6*area)};
  ix0/=12;iy0/=12;ixy0/=24;
  const ix=ix0-area*centroid.y*centroid.y;
  const iy=iy0-area*centroid.x*centroid.x;
  const ixy=ixy0-area*centroid.x*centroid.y;
  const avg=(ix+iy)/2;
  const radius=Math.hypot((ix-iy)/2,ixy);
  const i1=avg+radius,i2=avg-radius;
  const principalAngleDeg=.5*Math.atan2(-2*ixy,iy-ix)*180/Math.PI;
  return {
    points,area,perimeter,centroid,
    ix,iy,ixy,i1,i2,principalAngleDeg,
    polarCentroid:ix+iy,
    bounds:{minX,maxX,minY,maxY,width:maxX-minX,height:maxY-minY}
  };
}
function ellipsePoints(chord,thickness,samples=160){
  const c=positive(chord,"chord"),t=positive(thickness,"thickness");
  const n=Math.max(24,Math.min(480,Math.round(samples)));
  const a=c/2,b=t/2,pts=[];
  for(let i=0;i<n;i++){
    const q=2*Math.PI*i/n;
    pts.push({x:a+a*Math.cos(q),y:b*Math.sin(q)});
  }
  return pts;
}
function superellipsePoints(chord,thickness,exponent=2.5,samples=200){
  const c=positive(chord,"chord"),t=positive(thickness,"thickness");
  const nExp=finiteNumber(exponent,"exponent");
  if(nExp<1.2||nExp>8)throw new Error("superellipse exponent must be between 1.2 and 8");
  const n=Math.max(32,Math.min(480,Math.round(samples)));
  const a=c/2,b=t/2,pts=[];
  for(let i=0;i<n;i++){
    const q=2*Math.PI*i/n;
    const cs=Math.cos(q),sn=Math.sin(q);
    pts.push({
      x:a+a*Math.sign(cs)*Math.pow(Math.abs(cs),2/nExp),
      y:b*Math.sign(sn)*Math.pow(Math.abs(sn),2/nExp)
    });
  }
  return pts;
}
function rotatePoints(points,angleDeg){
  const angle=finiteNumber(angleDeg,"rotationDeg")*Math.PI/180;
  if(Math.abs(angle)<1e-12)return points.map(p=>({...p}));
  const props=polygonEngineeringProperties(points),c=props.centroid;
  const ca=Math.cos(angle),sa=Math.sin(angle);
  return points.map(p=>{
    const x=p.x-c.x,y=p.y-c.y;
    return {x:c.x+x*ca-y*sa,y:c.y+x*sa+y*ca};
  });
}
export const TUBE_PROFILE_PRESETS={
  K75_CONTROLLED:{
    label:"K75 controlled",
    status:"CONTROLLED_REFERENCE",
    family:"KAMM_NACA",chord:62,thickness:17.7,lambda:.75,exponent:2.5,rotationDeg:0
  },
  KAMM_SLENDER_DEV:{
    label:"Kamm slender DEV",
    status:"DEVELOPMENT_ONLY",
    family:"KAMM_NACA",chord:64,thickness:18,lambda:.72,exponent:2.5,rotationDeg:0
  },
  SUPERELLIPSE_STRUCTURAL_DEV:{
    label:"Superellipse structural DEV",
    status:"DEVELOPMENT_ONLY",
    family:"SUPERELLIPSE",chord:58,thickness:28,lambda:.75,exponent:2.8,rotationDeg:0
  },
  ELLIPSE_COMFORT_DEV:{
    label:"Ellipse comfort DEV",
    status:"DEVELOPMENT_ONLY",
    family:"ELLIPSE",chord:52,thickness:30,lambda:.75,exponent:2,rotationDeg:0
  }
};
export function buildTubeProfile({
  family="KAMM_NACA",
  chord,
  thickness,
  lambda=.75,
  exponent=2.5,
  rotationDeg=0,
  samples=160
}){
  const c=positive(chord,"chord"),t=positive(thickness,"thickness");
  let rawPoints,source={};
  if(family==="KAMM_NACA"){
    const k=buildKammTailProfile({retainedChord:c,maxThickness:t,lambda,samples});
    rawPoints=k.points;
    source={
      parentChord:k.parentChord,
      lambda:k.lambda,
      removedChord:k.removedChord,
      tailThickness:k.tailThickness,
      tailThicknessRatio:k.tailThicknessRatio,
      thicknessRatio:k.thicknessRatio,
      maxThicknessX:k.maxThicknessX
    };
  }else if(family==="ELLIPSE"){
    rawPoints=ellipsePoints(c,t,samples);
    source={parentChord:c,lambda:1,removedChord:0,tailThickness:0,tailThicknessRatio:0,thicknessRatio:t/c,maxThicknessX:c/2};
  }else if(family==="SUPERELLIPSE"){
    rawPoints=superellipsePoints(c,t,exponent,samples);
    source={parentChord:c,lambda:1,removedChord:0,tailThickness:0,tailThicknessRatio:0,thicknessRatio:t/c,maxThicknessX:c/2,exponent:Number(exponent)};
  }else throw new Error("unsupported profile family");

  const rotated=rotatePoints(rawPoints,rotationDeg);
  const props=polygonEngineeringProperties(rotated);
  return {
    schema:"veloxis.tube-profile.v1",
    family,
    chord:c,
    thickness:t,
    rotationDeg:Number(rotationDeg),
    exponent:Number(exponent),
    ...source,
    ...props,
    rawPoints:normalizeClosedPoints(rawPoints)
  };
}
export function uniformWallEstimate(profile,{wallThicknessMm,densityGcm3=1.55}){
  const wall=positive(wallThicknessMm,"wallThicknessMm");
  const density=positive(densityGcm3,"densityGcm3");
  const wallArea=profile.perimeter*wall;
  return {
    approximation:"THIN_WALL_UNIFORM",
    wallThicknessMm:wall,
    densityGcm3:density,
    wallAreaMm2:wallArea,
    massPerMetreG:wallArea*density
  };
}
export function compareProfiles(a,b){
  if(!a||!b)throw new Error("two profiles are required");
  const pct=(x,y)=>Math.abs(x)<1e-12?null:(y-x)/x*100;
  return {
    areaDeltaMm2:b.area-a.area,
    areaDeltaPct:pct(a.area,b.area),
    perimeterDeltaMm:b.perimeter-a.perimeter,
    perimeterDeltaPct:pct(a.perimeter,b.perimeter),
    ixDeltaPct:pct(a.ix,b.ix),
    iyDeltaPct:pct(a.iy,b.iy),
    polarDeltaPct:pct(a.polarCentroid,b.polarCentroid),
    widthDeltaMm:b.bounds.width-a.bounds.width,
    heightDeltaMm:b.bounds.height-a.bounds.height
  };
}
export function profileToCsv(profile){
  const rows=["index,x_mm,y_mm"];
  profile.points.forEach((p,i)=>rows.push([i,p.x.toFixed(6),p.y.toFixed(6)].join(",")));
  return rows.join("\n")+"\n";
}
export function profileToDxf(profile){
  const out=["0","SECTION","2","ENTITIES","0","LWPOLYLINE","8","VELOXIS_TUBE_PROFILE","90",String(profile.points.length),"70","1"];
  for(const p of profile.points)out.push("10",p.x.toFixed(6),"20",p.y.toFixed(6));
  out.push("0","ENDSEC","0","EOF");
  return out.join("\n")+"\n";
}
export function profileToSvg(profile,{margin=8}={}){
  const b=profile.bounds,w=b.width+margin*2,h=b.height+margin*2;
  const points=profile.points.map(p=>`${(p.x-b.minX+margin).toFixed(4)},${(b.maxY-p.y+margin).toFixed(4)}`).join(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(4)} ${h.toFixed(4)}" width="${w.toFixed(4)}mm" height="${h.toFixed(4)}mm"><polyline points="${points}" fill="none" stroke="black" stroke-width="0.25"/><line x1="${margin}" y1="${(b.maxY+margin).toFixed(4)}" x2="${(w-margin).toFixed(4)}" y2="${(b.maxY+margin).toFixed(4)}" stroke="gray" stroke-width="0.1"/></svg>\n`;
}
export function profileToJson(profile,meta={}){
  const compact={...profile};
  delete compact.rawPoints;
  return JSON.stringify({
    schema:"veloxis.tube-profile.export.v1",
    generated_at:new Date().toISOString(),
    meta,
    profile:compact
  },null,2);
}
