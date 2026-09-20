export function strengthGate(m){
  const required=["Xt","Xc","Yt","Yc","S"],missing=required.filter(k=>!Number.isFinite(+m?.[k])||+m[k]<=0);
  return {ok:missing.length===0,missing};
}
export function tsaiWuCoefficients(m){
  const g=strengthGate(m); if(!g.ok) return {ok:false,reason:"MISSING_STRENGTHS",missing:g.missing};
  if(!Number.isFinite(+m.F12)) return {ok:false,reason:"F12_REQUIRED",message:"Production/material-specific Tsai-Wu requires an explicit justified F12 basis."};
  const Xt=+m.Xt,Xc=+m.Xc,Yt=+m.Yt,Yc=+m.Yc,S=+m.S;
  return {ok:true,F1:1/Xt-1/Xc,F2:1/Yt-1/Yc,F11:1/(Xt*Xc),F22:1/(Yt*Yc),F66:1/(S*S),F12:+m.F12};
}
export function tsaiWu(stress,m){
  const c=tsaiWuCoefficients(m); if(!c.ok) return {...c,status:"BLOCKED"};
  const s1=+stress.sigma1,s2=+stress.sigma2,t=+stress.tau12;
  const linear=c.F1*s1+c.F2*s2;
  const quad=c.F11*s1*s1+c.F22*s2*s2+2*c.F12*s1*s2+c.F66*t*t;
  const FI=linear+quad;
  let reserveFactor=null;
  if(Math.abs(quad)<1e-16){ if(linear>0) reserveFactor=1/linear; }
  else { const disc=linear*linear+4*quad; if(disc>=0){const r=(-linear+Math.sqrt(disc))/(2*quad); if(r>0)reserveFactor=r;} }
  return {ok:true,status:FI>=1?"FAIL":"PASS",FI,reserveFactor,coefficients:c};
}
export function maximumStress(stress,m){
  const g=strengthGate(m); if(!g.ok) return {...g,status:"BLOCKED"};
  const s1=+stress.sigma1,s2=+stress.sigma2,t=+stress.tau12;
  const r1=s1>=0?s1/+m.Xt:-s1/+m.Xc,r2=s2>=0?s2/+m.Yt:-s2/+m.Yc,rs=Math.abs(t)/+m.S;
  const FI=Math.max(r1,r2,rs); return {ok:true,status:FI>=1?"FAIL":"PASS",FI,components:{fiber:r1,matrix:r2,shear:rs}};
}
export function hashin2D(stress,m){
  const g=strengthGate(m); if(!g.ok) return {...g,status:"BLOCKED"};
  const s1=+stress.sigma1,s2=+stress.sigma2,t=+stress.tau12,Xt=+m.Xt,Xc=+m.Xc,Yt=+m.Yt,Yc=+m.Yc,S=+m.S;
  const modes={};
  modes.fiber=s1>=0?(s1/Xt)**2+(t/S)**2:(s1/Xc)**2;
  modes.matrix=s2>=0?(s2/Yt)**2+(t/S)**2:(((Yc/(2*S))**2-1)*(s2/Yc)+(s2/(2*S))**2+(t/S)**2);
  const entries=Object.entries(modes).sort((a,b)=>b[1]-a[1]),FI=entries[0][1];
  return {ok:true,status:FI>=1?"FAIL":"PASS",FI,governingMode:entries[0][0],modes};
}
export function puck(stress,m){
  const needed=["RAt","RAc","p12Plus","p12Minus"],missing=needed.filter(k=>!Number.isFinite(+m?.puck?.[k]));
  if(missing.length) return {ok:false,status:"BLOCKED",reason:"PUCK_PARAMETERS_REQUIRED",missing};
  return {ok:false,status:"BLOCKED",reason:"PUCK_ENGINE_NOT_RELEASED",message:"Interface defined; implementation requires controlled Puck parameter convention and independent verification before use."};
}
export function evaluateFailure(stress,m,criterion="tsai-wu"){
  if(criterion==="tsai-wu") return tsaiWu(stress,m);
  if(criterion==="hashin") return hashin2D(stress,m);
  if(criterion==="max-stress") return maximumStress(stress,m);
  if(criterion==="puck") return puck(stress,m);
  throw new Error("Unknown criterion: "+criterion);
}
