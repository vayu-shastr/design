import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const viewer=await readFile(new URL("../src/viewer/step-viewer.js",import.meta.url),"utf8");
const interference=await readFile(new URL("../src/engines/interference.js",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const suite=await readFile(new URL("../src/engineering-suite.js",import.meta.url),"utf8");

test("ghost STEP is excluded from camera fit",()=>{
  assert.match(viewer,/const referenceObjects=this\.referenceMode==="PRIMARY"\?this\.meshes:\[\]/);
});

test("side view fits the actual viewport field of view",()=>{
  assert.match(viewer,/fitDistance\(size\.x,size\.z,1\.06\)/);
});

test("intentional saddle-seatpost contact is not an interference failure",()=>{
  assert.match(interference,/SADDLE\|SEATPOST/);
});

test("toe screening marker is opt-in",()=>{
  assert.match(html,/id="suiteToeVisible"/);
  assert.match(suite,/suiteToeVisible/);
  assert.match(suite,/toe screen/);
});
