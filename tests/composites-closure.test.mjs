import test from "node:test";
import assert from "node:assert/strict";
import {createPly} from "../src/engines/ply-book.js";
import {buildPlyArchitecture} from "../src/engines/ply-architecture.js";
import {createTraceGraph,addTraceNode,linkTrace,traceClosure} from "../src/engines/traceability.js";
import {screenLaminateAnalysis} from "../src/engines/analysis-feed.js";

const base={materialId:"MAT-A",orientationDeg:0,thicknessMm:.2,quantity:1,clockingDeg:0,overlapMm:0,termination:"STAGGERED"};

test("Ply Book accepts only positive integer governed layupOrder when supplied",()=>{
  assert.equal(createPly({...base,id:"P1",patchId:"DT-P01",side:"LEFT",surface:"OML",layupOrder:1}).layupOrder,1);
  assert.equal(createPly({...base,id:"P2",patchId:"DT-P01",side:"LEFT",surface:"OML"}).layupOrder,null);
  assert.throws(()=>createPly({...base,id:"P3",patchId:"DT-P01",side:"LEFT",surface:"OML",layupOrder:0}),/layup order/i);
  assert.throws(()=>createPly({...base,id:"P4",patchId:"DT-P01",side:"LEFT",surface:"OML",layupOrder:1.5}),/layup order/i);
});

test("Ply Architecture separates LEFT and RIGHT stacks and verifies explicit OML to IML order",()=>{
  const book={schema:"VYNDI_PLY_BOOK_V1",configurationId:"R539-EK75",revision:"Rev-1",status:"DEVELOPMENT",plies:[
    {...base,id:"P1",patchId:"DTHT-P01",side:"BOTH",surface:"OML",layupOrder:1},
    {...base,id:"P2L",patchId:"DTHT-P01",side:"LEFT",surface:"MID",orientationDeg:45,layupOrder:2},
    {...base,id:"P2R",patchId:"DTHT-P01",side:"RIGHT",surface:"MID",orientationDeg:-45,layupOrder:2},
    {...base,id:"P3",patchId:"DTHT-P01",side:"BOTH",surface:"IML",orientationDeg:90,layupOrder:3}
  ]};
  const patch=buildPlyArchitecture(book).patches[0];
  assert.deepEqual(patch.stacks.LEFT.layers.map(x=>x.sourcePlyId),["P1","P2L","P3"]);
  assert.deepEqual(patch.stacks.RIGHT.layers.map(x=>x.sourcePlyId),["P1","P2R","P3"]);
  assert.equal(patch.stacks.LEFT.orderStatus,"VERIFIED_OML_TO_IML");
  assert.equal(patch.stacks.RIGHT.orderStatus,"VERIFIED_OML_TO_IML");
});

test("Ply Architecture refuses to call a row-only sequence OML to IML when order is absent",()=>{
  const book={schema:"VYNDI_PLY_BOOK_V1",configurationId:"R539-EK75",revision:"Rev-1",status:"DEVELOPMENT",plies:[
    {...base,id:"P1",patchId:"DT-P01",side:"LEFT",surface:"OML"},
    {...base,id:"P2",patchId:"DT-P01",side:"LEFT",surface:"IML"}
  ]};
  const left=buildPlyArchitecture(book).patches[0].stacks.LEFT;
  assert.equal(left.orderStatus,"UNVERIFIED");
  assert.match(left.orderReason,/layupOrder/i);
});

test("release traceability remains UNVERIFIED until CAD and FEA mappings carry verification evidence",()=>{
  let g=createTraceGraph();
  g=addTraceNode(g,{id:"PATCH",kind:"PLY_PATCH"});
  g=addTraceNode(g,{id:"CAD:PATCH",kind:"CAD_PATCH",verification:"UNVERIFIED"});
  g=addTraceNode(g,{id:"FEA:PATCH",kind:"FEA_SET",verification:"UNVERIFIED"});
  g=linkTrace(g,{from:"PATCH",to:"CAD:PATCH",relation:"APPLIES_TO"});
  g=linkTrace(g,{from:"CAD:PATCH",to:"FEA:PATCH",relation:"MESHED_AS"});
  assert.equal(traceClosure(g,{requireVerifiedMappings:true}).status,"UNVERIFIED");

  let verified=createTraceGraph();
  verified=addTraceNode(verified,{id:"PATCH",kind:"PLY_PATCH"});
  verified=addTraceNode(verified,{id:"CAD:PATCH",kind:"CAD_PATCH",verification:"VERIFIED",source:"STEP_FACESET"});
  verified=addTraceNode(verified,{id:"FEA:PATCH",kind:"FEA_SET",verification:"VERIFIED",source:"SOLVER_SET"});
  verified=linkTrace(verified,{from:"PATCH",to:"CAD:PATCH",relation:"APPLIES_TO",verification:"VERIFIED"});
  verified=linkTrace(verified,{from:"CAD:PATCH",to:"FEA:PATCH",relation:"MESHED_AS",verification:"VERIFIED"});
  assert.equal(traceClosure(verified,{requireVerifiedMappings:true}).status,"PASS");
});

test("Analysis Studio can derive governed screening directly from a current CLT laminate solve",()=>{
  const material={Xt:1000,Xc:700,Yt:50,Yc:180,S:70,F12:0};
  const result=screenLaminateAnalysis({
    status:"PASS",
    points:[
      {ply:0,face:"bottom",stress12:{sigma1:100,sigma2:10,tau12:5},material},
      {ply:0,face:"top",stress12:{sigma1:120,sigma2:12,tau12:7},material}
    ]
  },{loadCase:"CLT current load vector",materialRevision:"MAT-REV-A"});
  assert.equal(result.sourceType,"CLT");
  assert.equal(result.samples.length,2);
  assert.ok(Number.isFinite(result.peak));
  assert.ok(result.samples[0].tsaiWu>=0);
  assert.ok(result.samples[0].hashin>=0);
});
