import {tsaiWu,hashin2D} from "./failure.js";

// Screen solver-supplied, ply-local plane stresses using the workbench's
// existing failure engine. This is one load case, not a release verdict.
export function screenPlySamples(payload,expected){
  const source=payload?.source;
  for(const k of ["configuration","size","cad_file","geometry_fingerprint","mesh_fingerprint","load_case","material_revision","solver","units"]){
    if(!String(source?.[k]??"").trim())throw new Error(`Missing source.${k}`);
  }
  if(source.configuration!==expected.configuration||source.size!==expected.size||source.cad_file!==expected.cadFile||
     source.geometry_fingerprint!==expected.cadSha256)
    throw new Error("Ply result does not match the loaded STEP configuration, size, filename and SHA-256");
  if(source.units!=="MPa")throw new Error("Stress and strength units must be MPa");
  if(!Array.isArray(payload.plies)||!payload.plies.length||payload.plies.length>20000)throw new Error("Expected 1–20000 ply samples");
  const samples=payload.plies.map((row,i)=>{
    for(const k of ["region","ply","element_id","strength_source"]){if(!String(row?.[k]??"").trim())throw new Error(`Ply sample ${i+1} missing ${k}`);}
    const s=row.stress,m=row.strength;
    for(const k of ["sigma1","sigma2","tau12"]){if(typeof s?.[k]!=="number"||!Number.isFinite(s[k]))throw new Error(`Ply sample ${i+1} invalid ${k}`);}
    for(const k of ["Xt","Xc","Yt","Yc","S"]){if(typeof m?.[k]!=="number"||!Number.isFinite(m[k])||m[k]<=0)throw new Error(`Ply sample ${i+1} invalid ${k}`);}
    if(typeof m.F12!=="number"||!Number.isFinite(m.F12))throw new Error(`Ply sample ${i+1} requires approved F12`);
    const f11=1/(m.Xt*m.Xc),f22=1/(m.Yt*m.Yc);
    if(m.F12**2>=f11*f22)throw new Error(`Ply sample ${i+1} F12 violates the convex interaction bound`);
    const tw=tsaiWu(s,m),hashin=hashin2D(s,m);
    if(!tw.ok||!hashin.ok||!Number.isFinite(tw.FI)||!Number.isFinite(hashin.FI))throw new Error(`Ply sample ${i+1} cannot be evaluated`);
    return {region:String(row.region),ply:String(row.ply),elementId:String(row.element_id),stress:s,
      tsaiWu:tw.FI,hashin:hashin.FI,mode:hashin.governingMode,
      direction:hashin.governingMode==="fiber"?(s.sigma1>=0?"fibre tension":"fibre compression"):(s.sigma2>=0?"matrix tension":"matrix compression")};
  });
  samples.sort((a,b)=>Math.max(b.tsaiWu,b.hashin)-Math.max(a.tsaiWu,a.hashin));
  return {samples,worst:samples[0],peak:Math.max(samples[0].tsaiWu,samples[0].hashin),source};
}

export function adjustmentGuidance(worst){
  if(!worst)return "Load traceable ply stresses and approved material allowables before proposing a frame adjustment.";
  const advice={
    "fibre tension":"Review 0° fibre continuity and load path; assess local fibre-direction reinforcement.",
    "fibre compression":"Check local buckling and fibre waviness; assess laminate stability and support.",
    "matrix tension":"Review transverse tension at the junction and ±45°/90° ply transitions.",
    "matrix compression":"Review transverse compression, shear, local contact and ply transitions."
  };
  return `${worst.region} · ply ${worst.ply} · ${worst.direction}: ${advice[worst.direction]} Rebuild CAD and mesh, rerun every affected load case, then check clearances, mass and manufacturability.`;
}
