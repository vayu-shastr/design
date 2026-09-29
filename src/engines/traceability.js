export const TRACE_KINDS=["CAD_PATCH","FEA_SET","PLY_PATCH","MATERIAL_CARD","TEST_CASE","DRAWING","INTERFACE","EVIDENCE"];
export function createTraceGraph(){return {schema:"VYNDI_TRACE_V1",nodes:[],links:[]};}
export function addTraceNode(graph,node){
  if(!node?.id)throw new Error("trace node id required");
  if(!TRACE_KINDS.includes(node.kind))throw new Error("unsupported trace kind "+node.kind);
  if(graph.nodes.some(x=>x.id===node.id))throw new Error("duplicate trace node "+node.id);
  const mappingKind=node.kind==="CAD_PATCH"||node.kind==="FEA_SET";
  return {...graph,nodes:[...graph.nodes,{
    id:node.id,kind:node.kind,label:node.label||node.id,revision:node.revision||null,source:node.source||null,
    verification:node.verification|| (mappingKind?"UNVERIFIED":"NOT_REQUIRED"),evidence:node.evidence||null
  }]};
}
export function linkTrace(graph,{from,to,relation,evidence=null,verification="UNVERIFIED"}){
  const ids=new Set(graph.nodes.map(n=>n.id));
  if(!ids.has(from)||!ids.has(to))throw new Error("trace link endpoint missing");
  return {...graph,links:[...graph.links,{from,to,relation:String(relation||"RELATED_TO"),evidence,verification}]};
}
export function setTraceNodeVerification(graph,id,{verification="VERIFIED",source=null,evidence=null}={}){
  if(!graph.nodes.some(n=>n.id===id))throw new Error("trace node not found: "+id);
  return {...graph,nodes:graph.nodes.map(n=>n.id===id?{...n,verification,source:source??n.source,evidence:evidence??n.evidence}:n)};
}
export function setTraceLinkVerification(graph,{from,to,relation,verification="VERIFIED",evidence=null}){
  let found=false;
  const links=graph.links.map(l=>{
    if(l.from===from&&l.to===to&&l.relation===relation){found=true;return {...l,verification,evidence:evidence??l.evidence};}
    return l;
  });
  if(!found)throw new Error("trace link not found");
  return {...graph,links};
}
export function traceClosure(graph,{requireVerifiedMappings=false}={}){
  const degree=Object.fromEntries(graph.nodes.map(n=>[n.id,0]));
  for(const l of graph.links){degree[l.from]=(degree[l.from]||0)+1;degree[l.to]=(degree[l.to]||0)+1;}
  const isolated=Object.entries(degree).filter(([,d])=>d===0).map(([id])=>id);
  const broken=graph.links.filter(l=>!Object.prototype.hasOwnProperty.call(degree,l.from)||!Object.prototype.hasOwnProperty.call(degree,l.to));
  const mappingNodes=requireVerifiedMappings?graph.nodes.filter(n=>["CAD_PATCH","FEA_SET"].includes(n.kind)&&n.verification!=="VERIFIED"):[];
  const mappingLinks=requireVerifiedMappings?graph.links.filter(l=>["APPLIES_TO","MESHED_AS"].includes(l.relation)&&l.verification!=="VERIFIED"):[];
  const unverifiedMappings=[...mappingNodes.map(n=>n.id),...mappingLinks.map(l=>`${l.from}→${l.to}`)];
  const status=broken.length?"FAIL":isolated.length?"PARTIAL":unverifiedMappings.length?"UNVERIFIED":"PASS";
  return {status,isolated,broken,unverifiedMappings,nodeCount:graph.nodes.length,linkCount:graph.links.length};
}
export function buildPatchTrace({patchId,cadFaceSet,feaSet,plyRows=[],testIds=[],drawingIds=[],mappingVerified=false,evidence=null}){
  let g=createTraceGraph();
  const verification=mappingVerified?"VERIFIED":"UNVERIFIED";
  const base=[
    {id:patchId,kind:"PLY_PATCH",label:patchId},
    {id:cadFaceSet,kind:"CAD_PATCH",label:cadFaceSet,verification,evidence},
    {id:feaSet,kind:"FEA_SET",label:feaSet,verification,evidence}
  ];
  for(const n of base)g=addTraceNode(g,n);
  g=linkTrace(g,{from:patchId,to:cadFaceSet,relation:"APPLIES_TO",verification,evidence});
  g=linkTrace(g,{from:cadFaceSet,to:feaSet,relation:"MESHED_AS",verification,evidence});
  for(const p of plyRows){
    const id="PLY:"+p.id;g=addTraceNode(g,{id,kind:"EVIDENCE",label:p.id});
    g=linkTrace(g,{from:patchId,to:id,relation:"CONTAINS",verification:"NOT_REQUIRED"});
  }
  for(const id of testIds){g=addTraceNode(g,{id,kind:"TEST_CASE",label:id});g=linkTrace(g,{from:feaSet,to:id,relation:"CORRELATED_BY",verification:"NOT_REQUIRED"});}
  for(const id of drawingIds){g=addTraceNode(g,{id,kind:"DRAWING",label:id});g=linkTrace(g,{from:cadFaceSet,to:id,relation:"DOCUMENTED_BY",verification:"NOT_REQUIRED"});}
  return g;
}
