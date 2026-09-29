function finite(v){return Number.isFinite(Number(v))?Number(v):null;}
function dimsFromBox(box){
  const min=box?.min||{},max=box?.max||{};
  const x0=finite(min.x),y0=finite(min.y),z0=finite(min.z),x1=finite(max.x),y1=finite(max.y),z1=finite(max.z);
  if([x0,y0,z0,x1,y1,z1].some(v=>v===null))return null;
  return {
    center:{x:(x0+x1)/2,y:(y0+y1)/2,z:(z0+z1)/2},
    xlen:Math.abs(x1-x0),ylen:Math.abs(y1-y0),zlen:Math.abs(z1-z0)
  };
}
function distXZ(a,b){return Math.hypot(a.x-b.x,a.z-b.z);}
export function detectWheelCentreDatums(boxes,{minDiameterMm=450,maxThicknessRatio=.18,maxRoundnessError=.08,clusterRadiusMm=35}={}){
  const candidates=[];
  for(const [index,box] of (boxes||[]).entries()){
    const d=dimsFromBox(box);if(!d)continue;
    const diameter=(d.xlen+d.zlen)/2;
    const roundness=Math.abs(d.xlen-d.zlen)/Math.max(d.xlen,d.zlen,1);
    const thicknessRatio=d.ylen/Math.max(diameter,1);
    if(d.xlen<minDiameterMm||d.zlen<minDiameterMm||roundness>maxRoundnessError||thicknessRatio>maxThicknessRatio)continue;
    candidates.push({index,...d.center,diameter,roundness,thickness:d.ylen});
  }
  const clusters=[];
  for(const c of candidates.sort((a,b)=>b.diameter-a.diameter||a.roundness-b.roundness)){
    let cluster=clusters.find(g=>distXZ(g.center,c)<=clusterRadiusMm);
    if(!cluster){
      cluster={center:{x:c.x,y:c.y,z:c.z},members:[],representative:c};
      clusters.push(cluster);
    }
    cluster.members.push(c);
    if(c.diameter>cluster.representative.diameter)cluster.representative=c;
    const w=cluster.members.reduce((sum,m)=>sum+m.diameter,0);
    cluster.center={
      x:cluster.members.reduce((sum,m)=>sum+m.x*m.diameter,0)/w,
      y:cluster.members.reduce((sum,m)=>sum+m.y*m.diameter,0)/w,
      z:cluster.members.reduce((sum,m)=>sum+m.z*m.diameter,0)/w
    };
  }
  if(clusters.length<2)return {status:"UNAVAILABLE",rear:null,front:null,wheelbaseMm:null,candidates,clusters};
  let best=null;
  for(let i=0;i<clusters.length;i++)for(let j=i+1;j<clusters.length;j++){
    const a=clusters[i],b=clusters[j],sep=Math.abs(a.center.x-b.center.x);
    const zDelta=Math.abs(a.center.z-b.center.z);
    const score=sep-zDelta*4;
    if(!best||score>best.score)best={a,b,score};
  }
  if(!best||Math.abs(best.a.center.x-best.b.center.x)<300)return {status:"UNAVAILABLE",rear:null,front:null,wheelbaseMm:null,candidates,clusters};
  const rear=best.a.center.x<best.b.center.x?best.a.center:best.b.center;
  const front=best.a.center.x<best.b.center.x?best.b.center:best.a.center;
  return {
    status:"DETECTED",
    rear:{...rear},front:{...front},
    wheelbaseMm:Math.hypot(front.x-rear.x,front.z-rear.z),
    candidates,clusters
  };
}
