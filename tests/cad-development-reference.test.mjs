import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {assessCadAuthority,cadReleaseStatus} from "../src/engines/cad-authority.js";
import developmentReferences from "../config/cad-development-references.json" with {type:"json"};

const sha="3b34e733fef129c7a6948c286578fc6e5c0108ee63696a28217825397ce8eac7";

test("registered R54 STEP is analysis-eligible but never release authority",()=>{
  const manifest={requiredComponentClasses:["FRAME","FORK","SEATPOST"],releaseBoundary:"DEVELOPMENT_CAD_EVIDENCE_ONLY",sizes:{M:{expectedFile:"AUTHORITY.step"}}};
  const result=assessCadAuthority({
    manifest,size:"M",fileName:"VELOXIS_R54_VAEA_M_KAMM_SEATTUBE_SMOOTH_FINAL(2).step",
    geometryFingerprint:sha,componentClasses:["ASSEMBLY"],liveBaseline:true,
    developmentReferences:developmentReferences.references
  });
  assert.equal(result.status,"RECOGNIZED_DEVELOPMENT_REFERENCE");
  assert.equal(result.canBeAnalysisReference,true);
  assert.equal(result.canBePrimary,false);
  assert.equal(result.releaseEligible,false);
  assert.equal(result.developmentReference.id,"R54-VAEA-M-KAMM-SEATTUBE-SMOOTH");
});

test("release gate stays blocked for an analysis-only CAD reference even when loaded",()=>{
  assert.equal(cadReleaseStatus({status:"SOLVED",evidence:{cadAuthority:{releaseEligible:false}}}),"BLOCKED");
  assert.equal(cadReleaseStatus({status:"SOLVED",evidence:{cadAuthority:{releaseEligible:true}}}),"PASS");
});

test("development registry stores the extracted STEP geometry audit",()=>{
  const ref=developmentReferences.references.find(x=>x.sha256===sha);
  assert.equal(ref.size,"M");
  assert.equal(ref.geometryAudit.wheelbaseMm,1008.27678451202);
  assert.equal(ref.geometryAudit.chainstayMm,418);
  assert.equal(ref.geometryAudit.bbDropMm,75);
  assert.equal(ref.geometryAudit.headAngleDeg,72);
  assert.equal(ref.geometryAudit.seatAngleDeg,73.7);
  assert.equal(ref.geometryAudit.forkOffsetMm,50.5);
  assert.equal(ref.geometryAudit.trailMm,59.323372572544486);
  assert.equal(ref.geometryAudit.seatTubeTopInterfaceMm,520);
});

test("Workbench passes STEP SHA into authority assessment and labels development references",async()=>{
  const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
  const suite=await readFile(new URL("../src/engineering-suite.js",import.meta.url),"utf8");
  assert.match(main,/cadDevelopmentReferences/);
  assert.match(main,/geometryFingerprint:r\.geometryFingerprint/);
  assert.match(main,/canBeAnalysisReference/);
  assert.match(main,/STEP DEV REF/);
  assert.match(suite,/cadReleaseStatus/);
});
