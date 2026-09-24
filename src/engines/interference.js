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
const DEFAULT_IGNORES=new Set([
  "AXLE_REAR|WHEEL_REAR","AXLE_FRONT|WHEEL_FRONT","ROTOR_REAR|WHEEL_REAR","ROTOR_FRONT|WHEEL_FRONT",
  "BB_SHELL|CHAINRING","BB_SHELL|CRANK","HEADSET_UPPER|STEM"
]);
function key(a,b){return [a.id,b.id].sort().join("|");}
export function scanAssemblyInterferences(assembly,{minimumGapMm=2,ignorePairs=[]}={}){
  const ignored=new Set([...DEFAULT_IGNORES,...ignorePairs.map(x=>Array.isArray(x)?[...x].sort().join("|"):String(x))]);
  const rows=[],items=assembly?.components||[];
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
    const a=items[i],b=items[j],k=key(a,b);
    if(ignored.has(k))continue;
    const gap=envelopeGap(a,b);
    const status=gap<0?"INTERFERENCE":gap<minimumGapMm?"MARGIN_LOW":"CLEAR";
    rows.push({a:a.id,b:b.id,gapMm:gap,status,method:"CONSERVATIVE_AABB_ENVELOPE"});
  }
  rows.sort((x,y)=>x.gapMm-y.gapMm);
  return {
    status:rows.some(x=>x.status==="INTERFERENCE")?"FAIL":rows.some(x=>x.status==="MARGIN_LOW")?"PARTIAL":"PASS",
    minimumGapMm,
    governing:rows[0]||null,
    rows,
    authority:"DEVELOPMENT_SCREENING_ONLY"
  };
}
export function filterInterferenceRows(result,ids){const set=new Set(ids);return (result?.rows||[]).filter(r=>set.has(r.a)||set.has(r.b));}
