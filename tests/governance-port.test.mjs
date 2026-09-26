import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import governance from "../config/workbench-governance.json" with {type:"json"};
import {STATE_ORDER,createState,invalidateFrom} from "../src/engines/state.js";

const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const readme=await readFile(new URL("../README.md",import.meta.url),"utf8");

test("workbench uses approved Vayu/VYNDI identity and keeps legacy names only for traceability",()=>{
  assert.match(html,/Vāyú Shastr · VYNDI VAEA Engineering Workbench/);
  assert.match(html,/\/brand\/vayu-primary-emblem\.png/);
  assert.match(html,/VĀYÚ SHASTR PVT LTD/);
  assert.match(readme,/Legacy `VELOXIS_\*` controlled filenames are retained/);
});

test("revision control distinguishes frame authority from front-end development",()=>{
  const ek75=governance.revisions.find(row=>row.id==="5.3.9 E-K75");
  const fk75=governance.revisions.find(row=>row.id==="5.4 FK75");
  assert.equal(ek75?.role,"frame_geometry_authority");
  assert.equal(fk75?.role,"preferred_front_end_development");
  assert.match(main,/Changing this selector does not silently rewrite the active E-K75 geometry/);
});

test("component interface register carries controlled fit requirements",()=>{
  const bb=governance.interfaces.find(row=>row.id==="IF-BB");
  const ht=governance.interfaces.find(row=>row.id==="IF-HT");
  const sp=governance.interfaces.find(row=>row.id==="IF-SP");
  assert.match(bb?.requirement||"",/T47 internal, 85\.5 mm/);
  assert.match(ht?.requirement||"",/IS41 upper \/ IS52 lower/);
  assert.match(sp?.requirement||"",/Ø27\.2 mm/);
  assert.match(html,/id="interfaceRegister"/);
});

test("material qualification is evidence gated",()=>{
  assert.match(html,/id="materialQualification"/);
  assert.match(main,/Published fibre values are not silently promoted to laminate allowables/);
  assert.ok(governance.materialQualificationRequired.includes("Xt / Xc / Yt / Yc / S12"));
});

test("geometry invalidation reaches manufacturing and validation",()=>{
  assert.deepEqual(STATE_ORDER,["geometry","cad","clearance","mesh","fea","plyStress","failure","laminate","manufacturing","validation"]);
  const state=createState();
  invalidateFrom(state,"geometry","governance test");
  assert.equal(state.manufacturing.status,"STALE");
  assert.equal(state.validation.status,"STALE");
});
