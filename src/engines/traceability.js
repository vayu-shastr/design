export const TRACE_KINDS=["CAD_PATCH","FEA_SET","PLY_PATCH","MATERIAL_CARD","TEST_CASE","DRAWING","INTERFACE","EVIDENCE"];
export function createTraceGraph(){return {schema:"VYNDI_TRACE_V1",nodes:[],links:[]};}
export function addTraceNode(graph,node){
  if(!node?.id)throw new Error("trace node id required");
  if(!TRACE_KINDS.includes(node.kind))throw new Error("unsupported trace kind "+node.kind);
  if(graph.nodes.some(x=>x.id===node.id))throw new Error("duplicate trace node "+node.id);
  return {...graph,nodes:[...graph.nodes,{id:node.id,kind:node.kind,label:node.label||node.id,revision:node.revision||null,source:node.source||null}]};
}
export function linkTrace(graph,{from,to,relation,evidence=null}){
  const ids=new Set(graph.nodes.map(n=>n.id));
  if(!ids.has(from)||!ids.has(to))throw new Error("trace link endpoint missing");
  return {...graph,links:[...graph.links,{from,to,relation:String(relation||"RELATED_TO"),evidence}]};
}
export function traceClosure(graph){
  const degree=Object.fromEntries(graph.nodes.map(n=>[n.id,0]));
  for(const l of graph.links){degree[l.from]=(degree[l.from]||0)+1;degree[l.to]=(degree[l.to]||0)+1;}
  const isolated=Object.entries(degree).filter(([,d])=>d===0).map(([id])=>id);
  const broken=graph.links.filter(l=>!degree.hasOwnProperty(l.from)||!degree.hasOwnProperty(l.to));
  return {status:broken.length?"FAIL":isolated.length?"PARTIAL":"PASS",isolated,broken,nodeCount:graph.nodes.length,linkCount:graph.links.length};
}
export function buildPatchTrace({patchId,cadFaceSet,feaSet,plyRows=[],testIds=[],drawingIds=[]}){
  let g=createTraceGraph();
  const base=[
    {id:patchId,kind:"PLY_PATCH",label:patchId},
    {id:cadFaceSet,kind:"CAD_PATCH",label:cadFaceSet},
    {id:feaSet,kind:"FEA_SET",label:feaSet}
  ];
  for(const n of base)g=addTraceNode(g,n);
  g=linkTrace(g,{from:patchId,to:cadFaceSet,relation:"APPLIES_TO"});
  g=linkTrace(g,{from:cadFaceSet,to:feaSet,relation:"MESHED_AS"});
  for(const p of plyRows){
    const id="PLY:"+p.id;g=addTraceNode(g,{id,kind:"EVIDENCE",label:p.id});
    g=linkTrace(g,{from:patchId,to:id,relation:"CONTAINS"});
  }
  for(const id of testIds){g=addTraceNode(g,{id,kind:"TEST_CASE",label:id});g=linkTrace(g,{from:feaSet,to:id,relation:"CORRELATED_BY"});}
  for(const id of drawingIds){g=addTraceNode(g,{id,kind:"DRAWING",label:id});g=linkTrace(g,{from:cadFaceSet,to:id,relation:"DOCUMENTED_BY"});}
  return g;
}
