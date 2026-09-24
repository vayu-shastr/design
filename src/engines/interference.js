function bounds(c){
  const p=c.center||{x:0,y:0,z:0},d=c.dimensions||{};
  if(c.shape==="torus"){
    const R=Number(d.majorRadiusMm||0)+Number(d.tubeRadiusMm||0),w=Number(d.widthMm||d.tubeRadiusMm*2||0)/2;
    return {min:{x:p.x-R,y:p.y-w,z:p.z-R},max:{x:p.x+R,y:p.y+w,z:p.z+R}};
  }
  if(c.shape==="disc"){
    const R=Number(d.radiusMm||0),t=Number(d.thicknessMm||2)/2;
    return {min:{x:p.x-R,y:p.y-t,z:p.z-R},max:{x:p.x+R,y:p.y+t,z:p.z+R}};
  }
  if(c.shape==="cylinder"){
    const r=Number(d.radiusMm||0),L=Number(d.lengthMm||0)/2;
    if(d.axis==="Y")return {min:{x:p.x-r,y:p.y-L,z:p.z-r},max:{x:p.x+r,y:p.y+L,z:p.z+r}};
    return {min:{x:p.x-r,y:p.y-r,z:p.z-L},max:{x:p.x+r,y:p.y+r,z:p.z+L}};
  }
  if(c.shape==="segment"){
    const a=d.a||p,b=d.b||p,r=Number(d.radiusMm||0);
    return {min:{x:Math.min(a.x,b.x)-r,y:Math.min(a.y,b.y)-r,z:Math.min(a.z,b.z)-r},max:{x:Math.max(a.x,b.x)+r,y:Math.max(a.y,b.y)+r,z:Math.max(a.z,b.z)+r}};
  }
  const sx=Number(d.x||0)/2,sy=Number(d.y||0)/2,sz=Number(d.z||0)/2;
  return {min:{x:p.x-sx,y:p.y-sy,z:p.z-sz},max:{x:p.x+sx,y:p.y+sy,z:p.z+sz}};
}
function axisGap(a0,a1,b0,b1){return Math.max(b0-a1,a0-b1,0);}
export function envelopeGap(a,b){
  const A=bounds(a),B=bounds(b);
  const gx=axisGap(A.min.x,A.max.x,B.min.x,B.max.x),gy=axisGap(A.min.y,A.max.y,B.min.y,B.max.y),gz=axisGap(A.min.z,A.max.z,B.min.z,B.max.z);
  if(gx||gy||gz)return Math.hypot(gx,gy,gz);
  const ox=Math.min(A.max.x,B.max.x)-Math.max(A.min.x,B.min.x);
  const oy=Math.min(A.max.y,B.max.y)-Math.max(A.min.y,B.min.y);
  const oz=Math.min(A.max.z,B.max.z)-Math.max(A.min.z,B.min.z);
  return -Math.min(ox,oy,oz);
}
function segmentSamples(seg,count=48){
  const a=seg.dimensions.a,b=seg.dimensions.b,out=[];
  for(let i=0;i<=count;i++){const t=i/count;out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});}
  return out;
}
function torusSegmentGap(torus,seg){
  const c=torus.center,d=torus.dimensions,R=+d.majorRadiusMm,r=+d.tubeRadiusMm,rs=+seg.dimensions.radiusMm||0;
  let min=Infinity;
  for(const p of segmentSamples(seg)){
    const radial=Math.hypot(p.x-c.x,p.z-c.z);
    const tubeDistance=Math.hypot(radial-R,p.y-c.y);
    min=Math.min(min,tubeDistance-r-rs);
  }
  return min;
}
function discSegmentGap(disc,seg){
  const c=disc.center,d=disc.dimensions,R=+d.radiusMm,t=(+d.thicknessMm||2)/2,rs=+seg.dimensions.radiusMm||0;
  let min=Infinity;
  for(const p of segmentSamples(seg)){
    const radial=Math.hypot(p.x-c.x,p.z-c.z),dy=Math.abs(p.y-c.y);
    const dr=Math.max(0,radial-R),da=Math.max(0,dy-t);
    const outside=Math.hypot(dr,da);
    const inside=radial<=R&&dy<=t?-Math.min(R-radial,t-dy):outside;
    min=Math.min(min,inside-rs);
  }
  return min;
}
function shapeGap(a,b){
  if(a.shape==="torus"&&b.shape==="segment")return torusSegmentGap(a,b);
  if(b.shape==="torus"&&a.shape==="segment")return torusSegmentGap(b,a);
  if(a.shape==="disc"&&b.shape==="segment")return discSegmentGap(a,b);
  if(b.shape==="disc"&&a.shape==="segment")return discSegmentGap(b,a);
  return envelopeGap(a,b);
}
const DEFAULT_IGNORE_PAIRS=[
  "AXLE_REAR|WHEEL_REAR","AXLE_FRONT|WHEEL_FRONT","ROTOR_REAR|WHEEL_REAR","ROTOR_FRONT|WHEEL_FRONT",
  "AXLE_REAR|ROTOR_REAR","AXLE_FRONT|ROTOR_FRONT","AXLE_REAR|UDH",
  "BB_SHELL|CHAINRING","BB_SHELL|CRANK","HEADSET_UPPER|STEM","STEM|HANDLEBAR","SADDLE|SEATPOST",
  "BB_SHELL|FRAME_ENV_CHAINSTAY","BB_SHELL|FRAME_ENV_DOWN_TUBE","BB_SHELL|FRAME_ENV_SEAT_TUBE",
  "HEADSET_LOWER|FRAME_ENV_HEAD_TUBE","HEADSET_LOWER|FRAME_ENV_FORK_UPPER","HEADSET_UPPER|FRAME_ENV_HEAD_TUBE",
  "SEATPOST|FRAME_ENV_SEAT_TUBE","SEATPOST|FRAME_ENV_TOP_TUBE","DI2_BATTERY|FRAME_ENV_DOWN_TUBE",
  "AXLE_REAR|FRAME_ENV_CHAINSTAY","AXLE_REAR|FRAME_ENV_SEATSTAY","AXLE_FRONT|FRAME_ENV_FORK_LOWER",
  "RD_SERVICE|UDH","RD_SERVICE|AXLE_REAR","FD_SERVICE|CHAINRING",
  "WHEEL_REAR|RIM_REAR","WHEEL_FRONT|RIM_FRONT","RIM_REAR|AXLE_REAR","RIM_FRONT|AXLE_FRONT",
  "DI2_FD_PORT|FD_PORT_REINFORCEMENT","DI2_RD_PORT|RD_PORT_REINFORCEMENT",
  "ROTOR_REAR|CALIPER_REAR","ROTOR_FRONT|CALIPER_FRONT"
];
const DEFAULT_IGNORES=new Set(DEFAULT_IGNORE_PAIRS.map(x=>x.split("|").sort().join("|")));
function key(a,b){return [a.id,b.id].sort().join("|");}
export function scanAssemblyInterferences(assembly,{minimumGapMm=2,ignorePairs=[]}={}){
  const ignored=new Set([...DEFAULT_IGNORES,...ignorePairs.map(x=>Array.isArray(x)?[...x].sort().join("|"):String(x))]);
  const rows=[],items=assembly?.components||[];
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
    const a=items[i],b=items[j],k=key(a,b);
    if(ignored.has(k))continue;
    if(a.kind==="frame_envelope"&&b.kind==="frame_envelope")continue;
    const gap=shapeGap(a,b);
    const service=a.kind==="service_envelope"||b.kind==="service_envelope";
    const approximateFrame=a.kind==="frame_envelope"||b.kind==="frame_envelope";
    const status=gap<0
      ?(service?(approximateFrame?"SERVICE_CAD_REQUIRED":"SERVICE_BLOCKED"):approximateFrame?"CAD_REQUIRED":"INTERFERENCE")
      :gap<minimumGapMm?(approximateFrame?(service?"SERVICE_CAD_REQUIRED":"CAD_REQUIRED"):"MARGIN_LOW"):"CLEAR";
    rows.push({a:a.id,b:b.id,gapMm:gap,status,method:(a.shape==="torus"||b.shape==="torus"||a.shape==="disc"||b.shape==="disc")?"SHAPE_AWARE_ENVELOPE":"CONSERVATIVE_AABB_ENVELOPE"});
  }
  rows.sort((x,y)=>x.gapMm-y.gapMm);
  const hard=rows.filter(x=>x.status==="INTERFERENCE");
  const service=rows.filter(x=>x.status==="SERVICE_BLOCKED");
  const cadRequired=rows.filter(x=>x.status==="CAD_REQUIRED"||x.status==="SERVICE_CAD_REQUIRED");
  return {
    status:hard.length?"FAIL":service.length?"PARTIAL_SERVICE":cadRequired.length?"PARTIAL_CAD":rows.some(x=>x.status==="MARGIN_LOW")?"PARTIAL":"PASS",
    minimumGapMm,
    governing:hard[0]||service[0]||cadRequired[0]||rows[0]||null,
    rows,hardInterferences:hard,serviceBlocks:service,cadRequired,
    authority:"DEVELOPMENT_SCREENING_ONLY"
  };
}
export function filterInterferenceRows(result,ids){const set=new Set(ids);return (result?.rows||[]).filter(r=>set.has(r.a)||set.has(r.b));}
