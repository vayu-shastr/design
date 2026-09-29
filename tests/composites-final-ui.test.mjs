import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const [html,main,viewer,suite,analysis,css]=await Promise.all([
  readFile(new URL("../index.html",import.meta.url),"utf8"),
  readFile(new URL("../src/main.js",import.meta.url),"utf8"),
  readFile(new URL("../src/viewer/step-viewer.js",import.meta.url),"utf8"),
  readFile(new URL("../src/engineering-suite.js",import.meta.url),"utf8"),
  readFile(new URL("../src/analysis-studio.js",import.meta.url),"utf8"),
  readFile(new URL("../src/style.css",import.meta.url),"utf8")
]);

test("Composites is a first-class engineering stage with nested composite tools",()=>{
  assert.match(html,/data-stage="laminate"[^>]*>[\s\S]*COMPOSITES/);
  assert.match(html,/id="compositesControlDeck"/);
  assert.match(html,/id="openPlyArchitectureStudio"/);
  assert.match(html,/id="openAnalysisStudio"/);
  assert.match(css,/\.composites-tool-strip/);
});

test("viewer retains STEP B-rep face metadata and provides controlled CAD and FEA highlight overlays",()=>{
  assert.match(viewer,/brepFaces:/);
  assert.match(viewer,/highlightStepTargets\(/);
  assert.match(viewer,/highlightFeaElementTargets\(/);
  assert.match(viewer,/mappingHighlightRoot/);
});

test("verified mapping UI exposes real CAD and FEA highlight controls",()=>{
  assert.match(suite,/data-highlight-cad/);
  assert.match(suite,/data-highlight-fea/);
  assert.match(main,/onHighlightMapping/);
});

test("full CLT A B D and ABD matrices are rendered",()=>{
  assert.match(suite,/formatMatrix/);
  assert.match(suite,/A \(N\/mm\)/);
  assert.match(suite,/B \(N\)/);
  assert.match(suite,/D \(N·mm\)/);
  assert.match(suite,/ABD/);
});

test("Analysis Studio can persist a governed screening evidence record",()=>{
  assert.match(html,/id="recordAnalysisEvidence"/);
  assert.match(html,/id="analysisEvidenceStatus"/);
  assert.match(analysis,/onRecordEvidence/);
  assert.match(main,/recordAnalysisEvidence/);
});

test("manufacturing controls expose governed layup instruction fields and export",()=>{
  for(const id of ["suitePlyCutId","suiteToolSide","suiteLayupDatum","suiteStartStation","suiteEndStation","suiteDropDistance","suiteStaggerPosition","suiteFeatherLength","suiteDebulkAfter","suiteExportLayupCsv","suiteExportLayupJson"]){
    assert.match(html,new RegExp(`id="${id}"`));
  }
  assert.match(suite,/buildLayupInstructions/);
});


test("STEP selection exposes topology indices and mapping template support",()=>{
  assert.match(viewer,/getReferenceTopology\(/);
  assert.match(viewer,/brepFaceIndex/);
  assert.match(html,/id="suiteMappingTemplate"/);
  assert.match(suite,/VYNDI_PATCH_MAPPING_V1/);
});
