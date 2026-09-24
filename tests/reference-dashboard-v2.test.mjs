import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const viewer=await readFile(new URL("../src/viewer/step-viewer.js",import.meta.url),"utf8");
const suite=await readFile(new URL("../src/engineering-suite.js",import.meta.url),"utf8");

test("reference dashboard exposes compact geometry quick choices",()=>{
  for(const size of ["XS","S","M","L","XL"])assert.match(html,new RegExp(`data-quick-size="${size}"`));
  for(const tyre of ["28","30","32","35","38","40"])assert.match(html,new RegExp(`data-quick-tyre="${tyre}"`));
  assert.match(main,/querySelectorAll\("\[data-quick-size\]"\)/);
  assert.match(main,/querySelectorAll\("\[data-quick-tyre\]"\)/);
});

test("premium dashboard carries six solver-gated analysis tiles without synthetic values",()=>{
  for(const id of ["sigma1","sigma2","tau12","failure","displacement","stiffness"]){
    assert.match(html,new RegExp(`data-result="${id}"`));
  }
  assert.equal((html.match(/NO DATA/g)||[]).length>=6,true);
  assert.doesNotMatch(html,/Illustrative FEA Result/i);
});

test("dashboard includes key dimensions, clearance and tube cross-section cards",()=>{
  assert.match(html,/id="dashboardKeyDimensions"/);
  assert.match(html,/id="clearanceCard"/);
  assert.match(html,/id="dashboardSectionCanvas"/);
  assert.match(main,/dashboardKeyDimensions/);
  assert.match(main,/dashboardSectionCanvas/);
});

test("stale STEP is a ghost and only controlled matching CAD becomes primary",()=>{
  assert.match(viewer,/setReferenceMode\(mode="GHOST"\)/);
  assert.match(main,/viewer\.setReferenceMode\("PRIMARY"\)/);
  assert.match(main,/viewer\.setReferenceMode\("GHOST"\)/);
});

test("service envelopes are hidden unless explicitly enabled",()=>{
  assert.match(html,/id="suiteServiceVisible"/);
  assert.match(viewer,/showServiceEnvelopes=false/);
  assert.match(suite,/suiteServiceVisible/);
});
