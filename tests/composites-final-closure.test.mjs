import test from "node:test";
import assert from "node:assert/strict";
import {normalizeVerifiedPatchMapping} from "../src/engines/patch-mapping.js";
import {buildPlyArchitecture} from "../src/engines/ply-architecture.js";
import {buildLayupInstructions,layupInstructionsToCsv} from "../src/engines/layup-instructions.js";
import {createEvidenceRegistry,upsertEvidence,evidenceFor} from "../src/engines/evidence-registry.js";

test("verified patch mapping requires real STEP and FEA geometry targets",()=>{
  const payload={
    schema:"VYNDI_PATCH_MAPPING_V1",
    configurationId:"R539-EK75",
    geometryFingerprint:"abc123",cadGeometryFingerprint:"step123",
    meshFingerprint:"mesh123",
    evidenceRef:"MAP-001",
    mappings:[{
      patchId:"DTHT-P01",
      cadFaceSet:"DTHT_FACESET",
      feaSet:"DTHT_SHELL_SET",
      stepTargets:[{meshIndex:0,brepFaceIndices:[2,3]}],
      feaElementTargets:[{elementId:"E1001",meshIndex:0,triangleIndices:[40,41]}]
    }]
  };
  const out=normalizeVerifiedPatchMapping(payload,{configurationId:"R539-EK75",geometryFingerprint:"abc123",cadGeometryFingerprint:"step123"});
  assert.equal(out.mappings[0].stepTargets[0].brepFaceIndices[0],2);
  assert.equal(out.mappings[0].feaElementTargets[0].elementId,"E1001");
});

test("patch mapping blocks label-only mappings that cannot highlight geometry",()=>{
  assert.throws(()=>normalizeVerifiedPatchMapping({
    schema:"VYNDI_PATCH_MAPPING_V1",configurationId:"R539-EK75",geometryFingerprint:"abc123",cadGeometryFingerprint:"step123",
    meshFingerprint:"mesh123",evidenceRef:"MAP-001",
    mappings:[{patchId:"DTHT-P01",cadFaceSet:"DTHT_FACESET",feaSet:"DTHT_SHELL_SET"}]
  },{configurationId:"R539-EK75",geometryFingerprint:"abc123",cadGeometryFingerprint:"step123"}),/stepTargets/i);
});

test("manufacturing layup instructions remain incomplete until production fields are governed",()=>{
  const book={schema:"VYNDI_PLY_BOOK_V1",configurationId:"R539-EK75",revision:"Rev-1",status:"DEVELOPMENT",plies:[
    {id:"P1",patchId:"DTHT-P01",materialId:"MAT-A",orientationDeg:0,thicknessMm:.2,quantity:1,side:"LEFT",surface:"OML",layupOrder:1,clockingDeg:0,overlapMm:10,termination:"STAGGERED"}
  ]};
  const architecture=buildPlyArchitecture(book);
  const out=buildLayupInstructions(architecture,book);
  assert.equal(out.status,"INCOMPLETE");
  assert.ok(out.rows[0].missing.includes("plyCutId"));
  assert.ok(out.rows[0].missing.includes("layupDatum"));
});

test("manufacturing layup instructions close when governed metadata is complete",()=>{
  const book={schema:"VYNDI_PLY_BOOK_V1",configurationId:"R539-EK75",revision:"Rev-1",status:"DEVELOPMENT",plies:[
    {id:"P1",patchId:"DTHT-P01",materialId:"MAT-A",orientationDeg:0,thicknessMm:.2,quantity:1,side:"LEFT",surface:"OML",layupOrder:1,clockingDeg:0,overlapMm:10,termination:"STAGGERED",
     plyCutId:"KIT-DTHT-001",toolSide:"A",layupDatum:"DTHT-DATUM-A",startStationMm:0,endStationMm:145,dropDistanceMm:15,staggerPositionMm:120,featherLengthMm:null,debulkAfter:true},
    {id:"P2",patchId:"DTHT-P01",materialId:"MAT-A",orientationDeg:90,thicknessMm:.2,quantity:1,side:"LEFT",surface:"IML",layupOrder:2,clockingDeg:0,overlapMm:0,termination:"FULL",
     plyCutId:"KIT-DTHT-002",toolSide:"A",layupDatum:"DTHT-DATUM-A",startStationMm:0,endStationMm:145,dropDistanceMm:null,staggerPositionMm:null,featherLengthMm:null,debulkAfter:false}
  ]};
  const architecture=buildPlyArchitecture(book);
  const out=buildLayupInstructions(architecture,book);
  assert.equal(out.status,"COMPLETE");
  assert.match(layupInstructionsToCsv(out),/KIT-DTHT-001/);
});

test("analysis evidence keeps governed metadata and can be updated deterministically",()=>{
  let reg=createEvidenceRegistry([]);
  reg=upsertEvidence(reg,{id:"ANL-001",domain:"LAMINATE",type:"ANALYSIS_SCREENING",ref:"CLT current load vector",hash:"abc",status:"SCREENING_ONLY",
    metadata:{geometryFingerprint:"geo-1",meshFingerprint:null,criterion:"tsai-wu",governingFI:.72}});
  reg=upsertEvidence(reg,{id:"ANL-001",domain:"LAMINATE",type:"ANALYSIS_SCREENING",ref:"CLT current load vector",hash:"def",status:"SCREENING_ONLY",
    metadata:{geometryFingerprint:"geo-1",meshFingerprint:null,criterion:"tsai-wu",governingFI:.75}});
  const rows=evidenceFor(reg,"LAMINATE");
  assert.equal(rows.length,1);
  assert.equal(rows[0].hash,"def");
  assert.equal(rows[0].metadata.governingFI,.75);
});
