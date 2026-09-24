export const MATERIAL_QUALIFICATION_FIELDS=[
  "commercialPrepreg","resinSystem","FAW","curedPlyThickness","density",
  "E1","E2","G12","v12","Xt","Xc","Yt","Yc","S",
  "cureCycle","Tg","supplierCertificate"
];
function present(v){return v!==null&&v!==undefined&&String(v).trim()!==""&&!(typeof v==="number"&&!Number.isFinite(v));}
export function qualifyMaterialCard(card={}){
  const aliases={
    commercialPrepreg:card.commercialPrepreg??card.product??card.label,
    resinSystem:card.resinSystem??card.resin,
    FAW:card.FAW??card.faw,
    curedPlyThickness:card.curedPlyThickness??card.thickness,
    density:card.density??card.densityGcm3,
    E1:card.E1,E2:card.E2,G12:card.G12,v12:card.v12,
    Xt:card.Xt,Xc:card.Xc,Yt:card.Yt,Yc:card.Yc,S:card.S??card.S12,
    cureCycle:card.cureCycle,
    Tg:card.Tg,
    supplierCertificate:card.supplierCertificate??card.certificate
  };
  const missing=MATERIAL_QUALIFICATION_FIELDS.filter(k=>!present(aliases[k]));
  return {
    status:missing.length?"INCOMPLETE":"QUALIFIED_FOR_ENGINEERING_REVIEW",
    missing,
    values:aliases,
    cltReady:["E1","E2","G12","v12","curedPlyThickness"].every(k=>present(aliases[k])),
    failureReady:["Xt","Xc","Yt","Yc","S"].every(k=>present(aliases[k])),
    releaseReady:missing.length===0
  };
}
export function qualifyMaterialSet(cards={}){
  const rows=Object.entries(cards).map(([id,card])=>({id,...qualifyMaterialCard(card)}));
  const qualified=rows.filter(x=>x.releaseReady);
  return {status:qualified.length?"QUALIFIED_CARD_PRESENT":"BLOCKED",rows,qualified:qualified.map(x=>x.id)};
}
