export function createBom(items=[]){return {schema:"VYNDI_BOM_V1",items:items.map(normalizeItem),status:"DEVELOPMENT"};}
function normalizeItem(x){
  const mass=x.massG==null?null:Number(x.massG);
  return {id:String(x.id),description:String(x.description||x.id),qty:Number(x.qty??1),massG:Number.isFinite(mass)&&mass>0?mass:null,source:x.source||null,status:x.status||"UNVERIFIED"};
}
export function bomRollup(bom){
  let knownG=0,unknown=[];
  for(const i of bom?.items||[]){
    if(Number.isFinite(i.massG))knownG+=i.massG*i.qty;else unknown.push(i.id);
  }
  return {knownMassG:knownG,unknownItems:unknown,status:unknown.length?"PARTIAL":"COMPLETE"};
}
export function upsertBomItem(bom,item){
  const row=normalizeItem(item),items=[...(bom.items||[])],i=items.findIndex(x=>x.id===row.id);
  if(i>=0)items[i]=row;else items.push(row);
  return {...bom,items};
}
export function defaultBikeBom(){
  return createBom([
    {id:"FRAME",description:"VYNDI Altitude frameset frame",massG:null,source:"VEDM-502",status:"TARGET_850_900_G_M"},
    {id:"FORK",description:"FK75 fork",massG:null,status:"UNVERIFIED"},
    {id:"SEATPOST",description:"27.2 mm seatpost",massG:null,status:"UNVERIFIED"},
    {id:"HEADSET",description:"IS41/IS52 headset",massG:null,status:"UNVERIFIED"},
    {id:"BB",description:"T47 internal bottom bracket",massG:null,status:"UNVERIFIED"},
    {id:"AXLES",description:"12x100 / 12x142 thru axles",massG:null,status:"UNVERIFIED"},
    {id:"BRAKES",description:"Flat mount calipers + 140/160 rotors",massG:null,status:"UNVERIFIED"},
    {id:"DRIVETRAIN",description:"Configured drivetrain / UDH",massG:null,status:"UNVERIFIED"}
  ]);
}
