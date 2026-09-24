function isNum(v){return typeof v==="number"&&Number.isFinite(v);}
export function diffObjects(a,b,{path=""}={}){
  const keys=new Set([...Object.keys(a||{}),...Object.keys(b||{})]),rows=[];
  for(const k of keys){
    const p=path?path+"."+k:k,va=a?.[k],vb=b?.[k];
    if(va&&vb&&typeof va==="object"&&typeof vb==="object"&&!Array.isArray(va)&&!Array.isArray(vb)){rows.push(...diffObjects(va,vb,{path:p}));continue;}
    if(JSON.stringify(va)===JSON.stringify(vb))continue;
    rows.push({path:p,from:va??null,to:vb??null,delta:isNum(va)&&isNum(vb)?vb-va:null});
  }
  return rows;
}
export function geometryRevisionDiff(fromRevision,toRevision,fromGeometry,toGeometry){
  const changes=diffObjects(fromGeometry,toGeometry);
  return {fromRevision,toRevision,changes,numericChanges:changes.filter(x=>x.delta!=null),status:changes.length?"CHANGED":"IDENTICAL"};
}
export function overlayVectors(fromNodes,toNodes){
  const ids=new Set([...Object.keys(fromNodes||{}),...Object.keys(toNodes||{})]);
  return [...ids].map(id=>{
    const a=fromNodes?.[id],b=toNodes?.[id];
    if(!a||!b)return {id,status:"MISSING"};
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
    return {id,dx,dy,dz,magnitudeMm:Math.hypot(dx,dy,dz),status:"OK"};
  });
}
