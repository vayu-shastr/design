import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with {type:"json"};
import {computePreviewGeometry} from "../src/engines/preview-geometry.js";
import {buildParametricAssembly,buildFrameInterferenceEnvelopes} from "../src/engines/assembly.js";
import {scanAssemblyInterferences} from "../src/engines/interference.js";
import {toeOverlapSweep} from "../src/engines/toe-overlap.js";
import {createPlyBook,addPly,summarizePlyBook} from "../src/engines/ply-book.js";
import {createTraceGraph,addTraceNode,linkTrace,traceClosure} from "../src/engines/traceability.js";
import {calculateLaminateMass} from "../src/engines/mass-model.js";
import {defaultBikeBom,bomRollup,upsertBomItem} from "../src/engines/bom.js";
import {geometryRevisionDiff,overlayVectors} from "../src/engines/revision-diff.js";
import {buildCfdCase,validateCfdResult} from "../src/engines/cfd.js";
import {createManufacturingPlan,updateManufacturingStage,manufacturingGate,MANUFACTURING_STAGES} from "../src/engines/manufacturing.js";
import {qcRegister,createInspection,qcDisposition} from "../src/engines/qc-ndt.js";
import {createValidationMatrix,updateValidationCase,validationGate,VALIDATION_CASES} from "../src/engines/validation.js";
import {buildSimcenterStructuralCase} from "../src/integrations/simcenter-bridge.js";
import {buildEvidencePacket,fingerprintEvidence} from "../src/integrations/vyndios-evidence.js";
import {releaseReadiness} from "../src/engines/release-readiness.js";

function preview(){
  const g=baseline.sizes.M;
  return computePreviewGeometry({size:g,inputs:{
    tyre:{bsd:622,inflatedHeight:35,inflatedWidth:35},
    wheelbase:g.wheelbase_reference,chainstay:g.cs,seatstay:500,seatTubeLength:g.seat_tube,
    bbDrop:g.bb_drop,crankLength:g.crank,forkOffset:g.fork_offset,headAngleDeg:g.ha,
    junctionDeltaX:0,junctionDeltaY:0,junctionDeltaZ:0,seatstayDropMm:0,datumOverrides:{}
  }});
}

test("parametric assembly carries governed interfaces and visible components",()=>{
  const p=preview(),a=buildParametricAssembly({preview:p});
  assert.ok(a.components.length>=17);
  assert.equal(a.components.find(x=>x.id==="BB_SHELL").dimensions.lengthMm,85.5);
  assert.equal(a.components.find(x=>x.id==="SEATPOST").meta.diameterMm,27.2);
  assert.equal(a.components.find(x=>x.id==="ROTOR_FRONT").dimensions.radiusMm,80);
  assert.ok(buildFrameInterferenceEnvelopes(p).some(x=>x.id==="FRAME_ENV_DOWN_TUBE"));
});

test("interference engine scans component-to-frame envelopes",()=>{
  const p=preview(),a=buildParametricAssembly({preview:p});
  const r=scanAssemblyInterferences({components:[...a.components,...buildFrameInterferenceEnvelopes(p)]});
  assert.ok(r.rows.length>100);
  assert.ok(r.rows.some(x=>x.a.startsWith("FRAME_ENV_")||x.b.startsWith("FRAME_ENV_")));
  assert.ok(Number.isFinite(r.governing.gapMm));
});

test("toe overlap performs a steered 3D crank sweep",()=>{
  const p=preview();
  const r=toeOverlapSweep({bb:p.nodes.bb,frontAxle:p.nodes.front,wheelRadius:p.wheelRadius,crankLength:170,tyreWidthMm:35});
  assert.equal(r.method,"3D_STEERED_WHEEL_TORUS_ENVELOPE_CRANK_SWEEP");
  assert.ok(r.samples.length>1000);
  assert.ok(Number.isFinite(r.governing.clearanceMm));
  assert.ok(new Set(r.samples.map(x=>x.steeringDeg)).size>5);
});

test("ply book is explicit and mass blocks incomplete data",()=>{
  let b=createPlyBook({configurationId:"R539-EK75"});
  b=addPly(b,{id:"P1",patchId:"DTHT-P01",materialId:"MAT1",orientationDeg:45,thicknessMm:.224,quantity:2,side:"BOTH",surface:"OML"});
  assert.equal(summarizePlyBook(b).totalPlyCount,2);
  const blocked=calculateLaminateMass({patches:{"DTHT-P01":{areaMm2:0}},plies:b.plies,materials:{MAT1:{densityGcm3:0}}});
  assert.equal(blocked.status,"PARTIAL");
  const ok=calculateLaminateMass({patches:{"DTHT-P01":{areaMm2:12000}},plies:b.plies,materials:{MAT1:{densityGcm3:1.55}}});
  assert.equal(ok.status,"ESTIMATED");
  assert.ok(ok.totalG>0);
});

test("CAD-FEA-ply traceability detects isolated nodes",()=>{
  let g=createTraceGraph();
  g=addTraceNode(g,{id:"CAD:P1",kind:"CAD_PATCH"});
  g=addTraceNode(g,{id:"FEA:P1",kind:"FEA_SET"});
  g=addTraceNode(g,{id:"PLY:P1",kind:"PLY_PATCH"});
  g=linkTrace(g,{from:"CAD:P1",to:"FEA:P1",relation:"MESHED_AS"});
  assert.equal(traceClosure(g).status,"PARTIAL");
  g=linkTrace(g,{from:"PLY:P1",to:"CAD:P1",relation:"APPLIES_TO"});
  assert.equal(traceClosure(g).status,"PASS");
});

test("BOM, mass and revision diff remain explicit",()=>{
  let b=defaultBikeBom();
  assert.equal(bomRollup(b).status,"PARTIAL");
  for(const item of b.items)b=upsertBomItem(b,{...item,massG:100});
  assert.equal(bomRollup(b).status,"COMPLETE");
  const d=geometryRevisionDiff("A","B",{reach:388,stack:555},{reach:390,stack:555});
  assert.equal(d.numericChanges[0].delta,2);
  const vec=overlayVectors({bb:{x:0,y:0,z:0}},{bb:{x:1,y:2,z:2}});
  assert.equal(vec[0].magnitudeMm,3);
});

test("CFD and Simcenter integrations create governed external solver cases",()=>{
  const c=buildCfdCase({configurationId:"R539-EK75",geometryFingerprint:"geo-1"});
  assert.equal(c.solver.status,"NOT_RUN");
  const r={configurationId:"R539-EK75",geometryFingerprint:"geo-1",rows:[{speedMS:11.11,yawDeg:0,Cd:.3}]};
  assert.equal(validateCfdResult(r,c).ok,true);
  const fea=buildSimcenterStructuralCase({configurationId:"R539-EK75",geometryFingerprint:"geo-1",meshRef:"M1",materialRef:"MAT1",loadCases:["LC1"]});
  assert.equal(fea.status,"PREPARED_NOT_RUN");
});

test("manufacturing, QC/NDT and validation are evidence-backed lifecycle gates",()=>{
  let m=createManufacturingPlan({configurationId:"R539-EK75"});
  assert.equal(manufacturingGate(m).status,"PARTIAL");
  assert.throws(()=>updateManufacturingStage(m,MANUFACTURING_STAGES[0],{status:"PASS"}));
  for(const id of MANUFACTURING_STAGES)m=updateManufacturingStage(m,id,{status:"PASS",evidence:["report:"+id]});
  assert.equal(manufacturingGate(m).status,"PASS");

  assert.throws(()=>createInspection({id:"N0",zone:"DTHT",method:"ULTRASONIC",criterion:"controlled",result:"PASS"}));
  const q=qcRegister([createInspection({id:"N1",zone:"DTHT",method:"ULTRASONIC",criterion:"controlled",result:"PASS",evidence:["NDT-REPORT-1"]})]);
  assert.equal(qcDisposition(q).status,"PASS");

  let v=createValidationMatrix({configurationId:"R539-EK75"});
  assert.throws(()=>updateValidationCase(v,VALIDATION_CASES[0],{status:"PASS"}));
  for(const id of VALIDATION_CASES)v=updateValidationCase(v,id,{status:"PASS",evidence:["TEST:"+id]});
  assert.equal(validationGate(v).status,"PASS");
});

test("VYNDI evidence packet is deterministic enough for content lineage and never grants release",()=>{
  const p=buildEvidencePacket({configurationId:"R539-EK75",revision:"5.3.9 E-K75",geometry:{x:1}});
  assert.match(p.fingerprint,/^fnv1a32-/);
  assert.equal(p.releaseAuthority,"HUMAN_APPROVAL_REQUIRED");
  assert.equal(fingerprintEvidence({a:1,b:2}),fingerprintEvidence({b:2,a:1}));
  const r=releaseReadiness({cad:"PASS",clearance:"PASS",material:"PASS",fea:"PASS",laminate:"PASS",manufacturing:"PASS",qc:"PASS",validation:"PASS",traceability:"PASS"});
  assert.equal(r.status,"READY_FOR_HUMAN_RELEASE_REVIEW");
});
