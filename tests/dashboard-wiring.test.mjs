import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");

test("all JavaScript id references exist in dashboard DOM",()=>{
  const ids=new Set([...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]));
  const refs=[...new Set([...main.matchAll(/\$\("([^"]+)"\)/g)].map(m=>m[1]))];
  const missing=refs.filter(id=>!ids.has(id));
  assert.deepEqual(missing,[]);
});

test("head angle is a visible wired geometry control",()=>{
  assert.match(html,/id="headAngle"/);
  assert.match(main,/headAngleDeg:\+\$\("headAngle"\)\.value/);
  assert.match(main,/"offset","headAngle","junctionX"/);
});

test("stage and analysis tabs switch real panels",()=>{
  assert.match(main,/function setAnalysisView\(name\)/);
  assert.match(main,/function activateStage\(name,label\)/);
  assert.match(main,/data-analysis-view/);
  assert.match(html,/data-analysis-view="clearance"/);
  assert.match(html,/data-analysis-view="validation"/);
});

test("menu and failure criterion controls have handlers",()=>{
  assert.match(html,/data-menu="file"/);
  assert.match(html,/data-menu="view"/);
  assert.match(html,/data-menu="tools"/);
  assert.match(html,/data-menu="settings"/);
  assert.match(html,/data-menu="help"/);
  assert.match(main,/querySelectorAll\("\[data-menu\]"\)/);
  assert.match(main,/\$\("criterion"\)\.addEventListener\("change"/);
});
