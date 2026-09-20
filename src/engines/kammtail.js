const CLOSED_TE_COEFFICIENT=-0.1036;

function number(value,name){
  const n=Number(value);
  if(!Number.isFinite(n)) throw new Error(`${name} must be finite`);
  return n;
}

function positive(value,name){
  const n=number(value,name);
  if(n<=0) throw new Error(`${name} must be > 0`);
  return n;
}

function polygonArea(points){
  let sum=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    sum+=a.x*b.y-b.x*a.y;
  }
  return Math.abs(sum)/2;
}

function polygonPerimeter(points){
  let p=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    p+=Math.hypot(b.x-a.x,b.y-a.y);
  }
  return p;
}

function polygonCentroid(points){
  let crossSum=0,cx=0,cy=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    const cross=a.x*b.y-b.x*a.y;
    crossSum+=cross;
    cx+=(a.x+b.x)*cross;
    cy+=(a.y+b.y)*cross;
  }
  if(Math.abs(crossSum)<1e-12) return {x:0,y:0};
  const f=1/(3*crossSum);
  return {x:cx*f,y:cy*f};
}

export function nacaSymmetricHalfThickness({xNorm,thicknessRatio,parentChord}){
  const x=number(xNorm,"xNorm");
  const t=positive(thicknessRatio,"thicknessRatio");
  const c=positive(parentChord,"parentChord");
  if(x<0||x>1) throw new Error("xNorm must be between 0 and 1");
  const y=5*t*c*(
    0.2969*Math.sqrt(x)
    -0.1260*x
    -0.3516*x*x
    +0.2843*x*x*x
    +CLOSED_TE_COEFFICIENT*x*x*x*x
  );
  return Math.max(0,y);
}

export function buildKammTailProfile({
  retainedChord,
  maxThickness,
  lambda=.75,
  samples=96
}){
  const retained=positive(retainedChord,"retainedChord");
  const thickness=positive(maxThickness,"maxThickness");
  const lam=number(lambda,"lambda");
  const count=Math.max(16,Math.min(400,Math.round(number(samples,"samples"))));
  if(lam<=0||lam>1) throw new Error("lambda must be > 0 and <= 1");

  const parentChord=retained/lam;
  const thicknessRatio=thickness/parentChord;
  if(thicknessRatio>=1) throw new Error("maxThickness must be smaller than the parent chord");

  const upper=[];
  for(let i=0;i<=count;i++){
    const xNorm=lam*i/count;
    upper.push({
      x:xNorm*parentChord,
      y:nacaSymmetricHalfThickness({xNorm,thicknessRatio,parentChord})
    });
  }
  const lower=[];
  for(let i=count;i>=0;i--){
    const xNorm=lam*i/count;
    lower.push({
      x:xNorm*parentChord,
      y:-nacaSymmetricHalfThickness({xNorm,thicknessRatio,parentChord})
    });
  }
  const points=[...upper,...lower.slice(1,-1)];
  const tailHalf=nacaSymmetricHalfThickness({xNorm:lam,thicknessRatio,parentChord});
  const tailThickness=2*tailHalf;
  const area=polygonArea(points);
  const perimeter=polygonPerimeter(points);
  const centroid=polygonCentroid(points);

  let computedMaxThickness=0;
  let maxThicknessX=0;
  for(let i=0;i<=1000;i++){
    const xNorm=i/1000;
    const full=2*nacaSymmetricHalfThickness({xNorm,thicknessRatio,parentChord});
    if(full>computedMaxThickness){
      computedMaxThickness=full;
      maxThicknessX=xNorm*parentChord;
    }
  }

  return {
    family:"NACA_00XX_SYMMETRIC_TRUNCATED",
    closedTrailingEdgeParent:true,
    retainedChord:retained,
    parentChord,
    lambda:lam,
    removedChord:parentChord-retained,
    maxThicknessInput:thickness,
    computedMaxThickness,
    maxThicknessX,
    thicknessRatio,
    tailThickness,
    tailThicknessRatio:tailThickness/thickness,
    area,
    perimeter,
    centroid,
    upper,
    lower,
    points
  };
}

export function kammProfileToCsv(profile){
  const rows=["index,x_mm,y_mm,x_over_parent_chord,y_over_parent_chord"];
  profile.points.forEach((p,i)=>{
    rows.push([
      i,
      p.x.toFixed(6),
      p.y.toFixed(6),
      (p.x/profile.parentChord).toFixed(8),
      (p.y/profile.parentChord).toFixed(8)
    ].join(","));
  });
  return rows.join("\n")+"\n";
}

export function kammProfileToJson(profile,meta={}){
  return JSON.stringify({
    schema:"veloxis.kammtail.profile.v1",
    generated_at:new Date().toISOString(),
    meta,
    profile:{
      family:profile.family,
      retained_chord_mm:profile.retainedChord,
      parent_chord_mm:profile.parentChord,
      lambda:profile.lambda,
      max_thickness_input_mm:profile.maxThicknessInput,
      computed_max_thickness_mm:profile.computedMaxThickness,
      max_thickness_station_mm:profile.maxThicknessX,
      thickness_ratio:profile.thicknessRatio,
      tail_thickness_mm:profile.tailThickness,
      tail_thickness_ratio:profile.tailThicknessRatio,
      section_area_mm2:profile.area,
      perimeter_mm:profile.perimeter,
      centroid_mm:profile.centroid,
      coordinates_mm:profile.points
    }
  },null,2);
}

export function kammProfileToDxf(profile){
  const out=[
    "0","SECTION","2","ENTITIES",
    "0","LWPOLYLINE",
    "8","KAMMTAIL_PROFILE",
    "90",String(profile.points.length),
    "70","1"
  ];
  for(const p of profile.points){
    out.push("10",p.x.toFixed(6),"20",p.y.toFixed(6));
  }
  out.push("0","ENDSEC","0","EOF");
  return out.join("\n")+"\n";
}
