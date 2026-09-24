import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import cadManifest from "../config/cad-authority.json" with {type:"json"};
import materials from "../config/materials.json" with {type:"json"};
import {assessCadAuthority,cadAuthorityCoverage} from "../src/engines/cad-authority.js";
import {qualifyMaterialCard,qualifyMaterialSet} from "../src/engines/material-qualification.js";
import {createEvidenceRegistry,addEvidence,evidenceCoverage,EVIDENCE_DOMAINS} from "../src/engines/evidence-registry.js";
import {exportWorkspaceState,importWorkspaceState} from "../src/engines/workspace-state.js";
import {assessWorkstreamClosure} from "../src/engines/workstream-closure.js";
import {validateSimcenterResult,buildSimcenterStructuralCase} from "../src/integrations/simcenter-bridge.js";

test("controlled CAD authority requires exact per-size file and component classes",()=>{
  const expected=cadManifest.sizes.M.expectedFile;
  const pass=assessCadAuthority({
    manifest:cadManifest,size:"M",fileName:expected,
    componentClasses:["FRAME","FORK","SEATPOST"],liveBaseline:true
  });
  assert.equal(pass.canBePrimary,true);
  assert.equal(pass.status,"MATCHING_CONTROLLED_ASSEMBLY");
  const wrong=assessCadAuthority({
    manifest:cadManifest,size:"M",fileName:"donor.step",
    componentClasses:["FRAME","FORK","SEATPOST"],liveBaseline:true
  });
  assert.equal(wrong.canBePrimary,false);
  assert.equal(wrong.status,"WRONG_FILE");
  assert.equal(cadAuthorityCoverage(cadManifest,{}).open.length,5);
});

test("current Toray cards stay blocked for full qualification when supplier fields are missing",()=>{
  const set=qualifyMaterialSet(materials.cards);
  assert.equal(set.status,"BLOCKED");
  for(const card of Object.values(materials.cards)){
    const q=qualifyMaterialCard(card);
    assert.equal(q.releaseReady,false);
    assert.equal(q.failureReady,false);
    assert.ok(q.missing.includes("S"));
    assert.ok(q.missing.includes("supplierCertificate"));
  }
});

test("evidence registry is domain controlled and reports open coverage",()=>{
  let r=createEvidenceRegistry([]);
  r=addEvidence(r,{id:"CAD-1",domain:"CAD",ref:"controlled.step",status:"VERIFIED"});
  const coverage=evidenceCoverage(r,EVIDENCE_DOMAINS);
  assert.equal(coverage.rows.find(x=>x.domain==="CAD").status,"PRESENT");
  assert.ok(coverage.open.includes("FEA"));
  assert.throws(()=>addEvidence(r,{id:"X",domain:"UNCONTROLLED"}));
});

test("workspace roundtrip is schema controlled",()=>{
  const payload=exportWorkspaceState({configurationId:"R539-EK75",plyBook:{plies:[]}});
  const restored=importWorkspaceState(payload);
  assert.equal(restored.configurationId,"R539-EK75");
  assert.throws(()=>importWorkspaceState({schema:"WRONG",state:{}}));
});

test("15 workstreams distinguish software closure from engineering evidence closure",()=>{
  const closure=assessWorkstreamClosure({
    assemblyReady:true,interferenceStatus:"PARTIAL",toeStatus:"OVERLAP",
    plyRows:0,traceStatus:"PARTIAL",feaEvidence:false,cfdEvidence:false,
    manufacturingStatus:"PARTIAL",qcStatus:"PARTIAL",validationStatus:"PARTIAL",
    massComplete:false,bomComplete:false,revisionCompared:false,vyndiReceipt:false,
    releaseStatus:"NO_GO"
  });
  assert.equal(closure.softwareReady,true);
  assert.equal(closure.evidenceClosed,false);
  assert.equal(closure.status,"SOFTWARE_CLOSED_EVIDENCE_OPEN");
  assert.equal(closure.rows.length,15);
});

test("Simcenter result acceptance is provenance gated",()=>{
  const caseDef=buildSimcenterStructuralCase({
    configurationId:"R539-EK75",geometryFingerprint:"geo-1234",
    meshRef:"mesh",materialRef:"material",loadCases:["LC01"]
  });
  const good=validateSimcenterResult({
    result:{configurationId:"R539-EK75",geometryFingerprint:"geo-1234",fields:{sigma1:{}}}
  },caseDef);
  assert.equal(good.ok,true);
  const bad=validateSimcenterResult({
    result:{configurationId:"OTHER",geometryFingerprint:"geo-x",fields:{sigma1:{}}}
  },caseDef);
  assert.equal(bad.ok,false);
  assert.ok(bad.errors.includes("configuration mismatch"));
});

test("workbench UI exposes closure, workspace, FEA import and evidence registry controls",async()=>{
  const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
  for(const id of [
    "suiteExportPlyJson","suitePlyFile","suiteMaterialQualification",
    "suiteSimFetch","suiteFeaFile","suiteEvidenceDomain","suiteAddEvidence",
    "suiteEvidenceRegistry","suiteExportWorkspace","suiteWorkspaceFile","suiteClosureMatrix"
  ])assert.match(html,new RegExp(`id="${id}"`));
});
