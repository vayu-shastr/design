import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const viewer=await readFile(new URL("../src/viewer/step-viewer.js",import.meta.url),"utf8");
const css=await readFile(new URL("../src/style.css",import.meta.url),"utf8");

test("viewport exposes an FEA scalar legend",()=>{
  for(const id of ["resultLegend","resultLegendTitle","resultLegendLoadCase","resultLegendMax","resultLegendMin","resultLegendSource"]){
    assert.match(html,new RegExp(`id="${id}"`));
  }
  assert.match(css,/\.result-gradient/);
});

test("result loading requires traceable solver lineage",()=>{
  assert.match(main,/function validateResultLineage\(payload\)/);
  for(const key of ["configuration","geometry_fingerprint","mesh_fingerprint","load_case"]){
    assert.match(main,new RegExp(key));
  }
  assert.match(main,/material_revision/);
});

test("scalar result mode hides development overlays and shows primary STEP",()=>{
  assert.match(viewer,/setResultMode\(active\)/);
  assert.match(viewer,/this\.frameSurfaceRoot\.visible=!on/);
  assert.match(viewer,/this\.referenceRoot\.visible=true/);
});

test("analysis cards can recall validated loaded result fields",()=>{
  assert.match(main,/const resultRegistry=new Map\(\)/);
  assert.match(main,/resultRegistry\.set/);
  assert.match(main,/querySelectorAll\("\.result-tile"\)/);
});
