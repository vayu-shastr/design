const zeros=()=>Array.from({length:3},()=>[0,0,0]);
const addScaled=(A,Q,k)=>{for(let i=0;i<3;i++)for(let j=0;j<3;j++)A[i][j]+=Q[i][j]*k};
const d2r=d=>d*Math.PI/180;

export function validateMaterial(m,{strength=false}={}){
  const req=["E1","E2","v12","G12"];
  if(strength) req.push("Xt","Xc","Yt","Yc","S");
  const missing=req.filter(k=>!Number.isFinite(Number(m?.[k]))||Number(m[k])<=0);
  return {ok:missing.length===0,missing};
}
export function reducedQ(m){
  const check=validateMaterial(m); if(!check.ok) throw new Error("Incomplete orthotropic card: "+check.missing.join(", "));
  const E1=+m.E1,E2=+m.E2,v12=+m.v12,G12=+m.G12,v21=v12*E2/E1,d=1-v12*v21;
  return [[E1/d,v12*E2/d,0],[v12*E2/d,E2/d,0],[0,0,G12]];
}
export function qbar(Q,angleDeg){
  const t=d2r(angleDeg),m=Math.cos(t),n=Math.sin(t),m2=m*m,n2=n*n,m4=m2*m2,n4=n2*n2,mn=m*n;
  const [Q11,Q12,Q22,Q66]=[Q[0][0],Q[0][1],Q[1][1],Q[2][2]];
  const c=Q12+2*Q66;
  return [
    [Q11*m4+2*c*m2*n2+Q22*n4,(Q11+Q22-4*Q66)*m2*n2+Q12*(m4+n4),(Q11-Q12-2*Q66)*m*m*m*n-(Q22-Q12-2*Q66)*m*n*n*n],
    [(Q11+Q22-4*Q66)*m2*n2+Q12*(m4+n4),Q11*n4+2*c*m2*n2+Q22*m4,(Q11-Q12-2*Q66)*m*n*n*n-(Q22-Q12-2*Q66)*m*m*m*n],
    [(Q11-Q12-2*Q66)*m*m*m*n-(Q22-Q12-2*Q66)*m*n*n*n,(Q11-Q12-2*Q66)*m*n*n*n-(Q22-Q12-2*Q66)*m*m*m*n,(Q11+Q22-2*Q12-2*Q66)*m2*n2+Q66*(m4+n4)]
  ];
}
export function buildABD(plies){
  if(!Array.isArray(plies)||!plies.length) throw new Error("Laminate has no plies");
  const total=plies.reduce((s,p)=>s+Number(p.thickness||0),0);
  if(!(total>0)) throw new Error("Laminate thickness must be positive");
  let z=-total/2; const A=zeros(),B=zeros(),D=zeros(),layers=[];
  for(const [index,p] of plies.entries()){
    const t=Number(p.thickness); if(!(t>0)) throw new Error("Invalid ply thickness at "+index);
    const z0=z,z1=z+t,Q=reducedQ(p.material),Qb=qbar(Q,Number(p.angle||0));
    addScaled(A,Qb,z1-z0); addScaled(B,Qb,(z1*z1-z0*z0)/2); addScaled(D,Qb,(z1**3-z0**3)/3);
    layers.push({...p,index,z0,z1,Q,Qbar:Qb}); z=z1;
  }
  return {A,B,D,ABD:[...A.map((r,i)=>[...r,...B[i]]),...B.map((r,i)=>[...r,...D[i]])],layers,totalThickness:total};
}
export function solveLinear(A,b){
  const n=b.length,M=A.map((r,i)=>[...r.map(Number),Number(b[i])]);
  for(let c=0;c<n;c++){
    let p=c; for(let r=c+1;r<n;r++) if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;
    if(Math.abs(M[p][c])<1e-14) throw new Error("Singular laminate matrix");
    [M[c],M[p]]=[M[p],M[c]]; const d=M[c][c]; for(let j=c;j<=n;j++)M[c][j]/=d;
    for(let r=0;r<n;r++) if(r!==c){const f=M[r][c]; for(let j=c;j<=n;j++)M[r][j]-=f*M[c][j];}
  }
  return M.map(r=>r[n]);
}
export function solveLaminate(abd,{N=[0,0,0],M=[0,0,0]}){
  const x=solveLinear(abd.ABD,[...N,...M]);
  return {midplaneStrain:x.slice(0,3),curvature:x.slice(3,6)};
}
const localStrain=(e,a)=>{
  const t=d2r(a),m=Math.cos(t),n=Math.sin(t),[ex,ey,g]=e;
  return [m*m*ex+n*n*ey+m*n*g,n*n*ex+m*m*ey-m*n*g,-2*m*n*ex+2*m*n*ey+(m*m-n*n)*g];
};
const matVec=(A,x)=>A.map(r=>r.reduce((s,v,i)=>s+v*x[i],0));
export function recoverPlyStresses(abd,solution){
  const e0=solution.midplaneStrain,k=solution.curvature;
  return abd.layers.flatMap(layer=>[layer.z0,layer.z1].map((z,face)=>{
    const eg=e0.map((v,i)=>v+z*k[i]);
    const el=localStrain(eg,layer.angle||0);
    const sl=matVec(layer.Q,el);
    return {ply:layer.index,angle:layer.angle,z,face:face===0?"bottom":"top",strain12:el,stress12:{sigma1:sl[0],sigma2:sl[1],tau12:sl[2]},material:layer.material};
  }));
}
