import {buildTubeProfile,polygonEngineeringProperties} from "./tube-profile.js";

function finite(value,name){
  const n=Number(value);
  if(!Number.isFinite(n))throw new Error(`${name} must be finite`);
  return n;
}
function positiveInt(value,name,min=2,max=400){
  const n=Math.round(finite(value,name));
  if(n<min||n>max)throw new Error(`${name} must be between ${min} and ${max}`);
  return n;
}
function vec(a,b){return {x:b.x-a.x,y:b.y-a.y,z:b.z-a.z};}
function add(a,b){return {x:a.x+b.x,y:a.y+b.y,z:a.z+b.z};}
function mul(a,s){return {x:a.x*s,y:a.y*s,z:a.z*s};}
function cross3(a,b){return {x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x};}
function dot3(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}
function len3(a){return Math.hypot(a.x,a.y,a.z);}
function norm3(a){
  const l=len3(a);
  if(l<1e-12)throw new Error("zero-length vector");
  return mul(a,1/l);
}
function triArea(a,b,c){return .5*len3(cross3(vec(a,b),vec(a,c)));}
function cross2(a,b){return a.x*b.y-a.y*b.x;}

export function loftBlend(t,continuity="C2"){
  const q=Math.max(0,Math.min(1,finite(t,"t")));
  if(continuity==="LINEAR")return q;
  if(continuity==="C1")return q*q*(3-2*q);
  if(continuity==="C2")return q*q*q*(q*(q*6-15)+10);
  throw new Error("continuity must be LINEAR, C1 or C2");
}

function rayPolygonRadius(points,centroid,theta){
  const d={x:Math.cos(theta),y:Math.sin(theta)};
  let hit=Infinity;
  for(let i=0;i<points.length;i++){
    const a={x:points[i].x-centroid.x,y:points[i].y-centroid.y};
    const b0=points[(i+1)%points.length];
    const b={x:b0.x-centroid.x,y:b0.y-centroid.y};
    const e={x:b.x-a.x,y:b.y-a.y};
    const den=cross2(d,e);
    if(Math.abs(den)<1e-12)continue;
    const u=cross2(a,e)/den;
    const v=cross2(a,d)/den;
    if(u>=-1e-9&&v>=-1e-9&&v<=1+1e-9)hit=Math.min(hit,Math.max(0,u));
  }
  if(!Number.isFinite(hit))throw new Error("profile radial resampling failed");
  return hit;
}

export function radialResampleProfile(profile,count=72){
  const n=positiveInt(count,"profile point count",24,360);
  const props=profile.centroid&&profile.points?profile:polygonEngineeringProperties(profile.points||profile);
  const points=props.points||profile.points;
  const centroid=props.centroid;
  const out=[];
  for(let i=0;i<n;i++){
    const theta=2*Math.PI*i/n;
    const r=rayPolygonRadius(points,centroid,theta);
    out.push({x:r*Math.cos(theta),y:r*Math.sin(theta)});
  }
  return out;
}

function controlledProfiles(baseline,pointsPerRing){
  return baseline.k75.section_morph.map(row=>{
    const [station,chord,thickness]=row;
    return {
      station:Number(station),
      authority:"CONTROLLED_REFERENCE",
      profile:buildTubeProfile({
        family:"KAMM_NACA",
        chord:Number(chord),
        thickness:Number(thickness),
        lambda:Number(baseline.k75.lambda),
        rotationDeg:0,
        samples:Math.max(180,pointsPerRing*2)
      })
    };
  });
}

function controlsWithOverride(baseline,pointsPerRing,override){
  const controls=controlledProfiles(baseline,pointsPerRing);
  if(!override)return controls;
  const s=finite(override.station,"override station");
  if(s<0||s>1)throw new Error("override station must be between 0 and 1");
  const item={
    station:s,
    authority:override.authorityMatch?"CONTROLLED_REFERENCE":"DEVELOPMENT_OVERRIDE",
    profile:override.profile
  };
  const at=controls.findIndex(c=>Math.abs(c.station-s)<1e-8);
  if(at>=0)controls[at]=item;else controls.push(item);
  return controls.sort((a,b)=>a.station-b.station);
}

function sampledControls(controls,pointsPerRing){
  return controls.map(c=>({...c,radial:radialResampleProfile(c.profile,pointsPerRing)}));
}

function ringSectionAt(controls,s,continuity){
  if(s<=controls[0].station)return controls[0].radial.map(p=>({...p}));
  if(s>=controls.at(-1).station)return controls.at(-1).radial.map(p=>({...p}));
  for(let i=0;i<controls.length-1;i++){
    const a=controls[i],b=controls[i+1];
    if(s>=a.station&&s<=b.station){
      const raw=(s-a.station)/(b.station-a.station);
      const q=loftBlend(raw,continuity);
      return a.radial.map((p,j)=>({
        x:p.x+(b.radial[j].x-p.x)*q,
        y:p.y+(b.radial[j].y-p.y)*q
      }));
    }
  }
  throw new Error("loft station interpolation failed");
}

function rotatedBasis(normal,transverse,tangent,angleRad){
  if(Math.abs(angleRad)<1e-12)return {normal,transverse};
  const ca=Math.cos(angleRad),sa=Math.sin(angleRad);
  const n=add(mul(normal,ca),mul(transverse,sa));
  const y=add(mul(transverse,ca),mul(normal,-sa));
  if(Math.abs(dot3(n,tangent))>1e-7||Math.abs(dot3(y,tangent))>1e-7)throw new Error("loft basis rotation lost orthogonality");
  return {normal:n,transverse:y};
}

export function buildK75Loft({
  baseline,
  start,
  end,
  continuity="C2",
  ringCount=41,
  pointsPerRing=72,
  twistDeg=0,
  override=null
}){
  if(!baseline?.k75?.section_morph)throw new Error("baseline K75 section morph is required");
  const ringsN=positiveInt(ringCount,"ringCount",3,240);
  const pointsN=positiveInt(pointsPerRing,"pointsPerRing",24,240);
  const start3={x:finite(start.x,"start.x"),y:finite(start.y,"start.y"),z:finite(start.z,"start.z")};
  const end3={x:finite(end.x,"end.x"),y:finite(end.y,"end.y"),z:finite(end.z,"end.z")};
  const axis=vec(start3,end3),length=len3(axis);
  if(length<1)throw new Error("loft path must be at least 1 mm");
  const tangent=norm3(axis);
  const transverse={x:0,y:1,z:0};
  if(Math.abs(dot3(tangent,transverse))>.98)throw new Error("loft path is too close to transverse Y axis");
  const normal=norm3(cross3(tangent,transverse));
  const twist=finite(twistDeg,"twistDeg")*Math.PI/180;

  const controlSections=sampledControls(controlsWithOverride(baseline,pointsN,override),pointsN);
  const vertices=[];
  const rings=[];
  let minArea=Infinity,maxArea=-Infinity,minPerimeter=Infinity,maxPerimeter=-Infinity;

  for(let i=0;i<ringsN;i++){
    const station=i/(ringsN-1);
    const rawSection=ringSectionAt(controlSections,station,continuity);
    const rawProps=polygonEngineeringProperties(rawSection);
    const section=rawSection.map(p=>({x:p.x-rawProps.centroid.x,y:p.y-rawProps.centroid.y}));
    const sectionProps=polygonEngineeringProperties(section);
    minArea=Math.min(minArea,sectionProps.area);maxArea=Math.max(maxArea,sectionProps.area);
    minPerimeter=Math.min(minPerimeter,sectionProps.perimeter);maxPerimeter=Math.max(maxPerimeter,sectionProps.perimeter);
    const center=add(start3,mul(axis,station));
    const twistQ=loftBlend(station,continuity);
    const basis=rotatedBasis(normal,transverse,tangent,twist*twistQ);
    const ring=[];
    for(const p of section){
      const point=add(center,add(mul(basis.normal,p.x),mul(basis.transverse,p.y)));
      ring.push(point);
      vertices.push(point.x,point.y,point.z);
    }
    rings.push({station,center,centroid:{...center},areaMm2:sectionProps.area,perimeterMm:sectionProps.perimeter,points:ring});
  }

  const indices=[];
  let surfaceAreaMm2=0;
  for(let i=0;i<ringsN-1;i++){
    for(let j=0;j<pointsN;j++){
      const j2=(j+1)%pointsN;
      const a=i*pointsN+j,b=i*pointsN+j2,c=(i+1)*pointsN+j2,d=(i+1)*pointsN+j;
      indices.push(a,b,c,a,c,d);
      const A=rings[i].points[j],B=rings[i].points[j2],C=rings[i+1].points[j2],D=rings[i+1].points[j];
      surfaceAreaMm2+=triArea(A,B,C)+triArea(A,C,D);
    }
  }

  const developmentOverride=controlSections.some(c=>c.authority==="DEVELOPMENT_OVERRIDE");
  return {
    schema:"veloxis.tube-loft.v1",
    family:"K75_MULTI_STATION_LOFT",
    status:"DEVELOPMENT_NOT_RELEASED",
    continuity,
    continuityOrder:continuity==="C2"?2:continuity==="C1"?1:0,
    cadContinuityCertified:false,
    path:{start:start3,end:end3,lengthMm:length,tangent},
    ringCount:ringsN,
    pointsPerRing:pointsN,
    twistDeg:Number(twistDeg),
    controls:controlSections.map(c=>({
      station:c.station,
      authority:c.authority,
      family:c.profile.family,
      chordMm:c.profile.chord,
      thicknessMm:c.profile.thickness,
      lambda:c.profile.lambda??null
    })),
    authorityMatch:!developmentOverride,
    developmentOverride,
    sectionEnvelope:{
      minAreaMm2:minArea,maxAreaMm2:maxArea,
      minPerimeterMm:minPerimeter,maxPerimeterMm:maxPerimeter
    },
    surfaceAreaMm2,
    vertices,
    indices,
    rings
  };
}

export function loftToObj(loft){
  const out=["# VELOXIS VAEA tube loft","o VELOXIS_K75_LOFT"];
  for(let i=0;i<loft.vertices.length;i+=3)out.push(`v ${loft.vertices[i].toFixed(6)} ${loft.vertices[i+1].toFixed(6)} ${loft.vertices[i+2].toFixed(6)}`);
  for(let i=0;i<loft.indices.length;i+=3)out.push(`f ${loft.indices[i]+1} ${loft.indices[i+1]+1} ${loft.indices[i+2]+1}`);
  return out.join("\n")+"\n";
}

export function loftToStl(loft){
  const v=i=>({x:loft.vertices[i*3],y:loft.vertices[i*3+1],z:loft.vertices[i*3+2]});
  const out=["solid VELOXIS_K75_LOFT"];
  for(let i=0;i<loft.indices.length;i+=3){
    const a=v(loft.indices[i]),b=v(loft.indices[i+1]),c=v(loft.indices[i+2]);
    const n=norm3(cross3(vec(a,b),vec(a,c)));
    out.push(`  facet normal ${n.x.toExponential(8)} ${n.y.toExponential(8)} ${n.z.toExponential(8)}`);
    out.push("    outer loop");
    for(const p of [a,b,c])out.push(`      vertex ${p.x.toFixed(6)} ${p.y.toFixed(6)} ${p.z.toFixed(6)}`);
    out.push("    endloop","  endfacet");
  }
  out.push("endsolid VELOXIS_K75_LOFT");
  return out.join("\n")+"\n";
}

export function loftToJson(loft,meta={}){
  return JSON.stringify({
    schema:"veloxis.tube-loft.export.v1",
    generated_at:new Date().toISOString(),
    meta,
    loft:{
      family:loft.family,status:loft.status,
      continuity:loft.continuity,
      continuity_order:loft.continuityOrder,
      cad_continuity_certified:loft.cadContinuityCertified,
      authority_match:loft.authorityMatch,
      development_override:loft.developmentOverride,
      path:loft.path,
      ring_count:loft.ringCount,
      points_per_ring:loft.pointsPerRing,
      twist_deg:loft.twistDeg,
      controls:loft.controls,
      section_envelope:loft.sectionEnvelope,
      surface_area_mm2:loft.surfaceAreaMm2,
      vertices_xyz_mm:loft.vertices,
      triangle_indices:loft.indices
    }
  },null,2);
}
