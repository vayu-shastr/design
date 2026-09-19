import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with { type: "json" };
import {createState,invalidateFrom,markSolved} from "../src/engines/state.js";
import {derivedGeometry,k75SectionAt} from "../src/engines/geometry.js";

test("E-K75 is datum zero and not Rev 5.3.8",()=>{
  assert.equal(baseline.configuration_id,"R539-EK75");
  assert.equal(baseline.workbench_role,"ACTIVE_BASELINE");
  assert.equal(baseline.dt_ht_junction.ui_delta_origin_mm,0);
  assert.equal(baseline.dt_ht_junction.baseline_definition_mm,8);
});

test("all sizes preserve 75 mm BB drop baseline",()=>{
  for(const g of Object.values(baseline.sizes)) assert.equal(g.bb_drop,75);
});

test("geometry edit invalidates every downstream state",()=>{
  const s=createState();
  markSolved(s,"cad",{test:true});
  markSolved(s,"fea",{test:true});
  markSolved(s,"failure",{test:true});
  invalidateFrom(s,"geometry","test edit");
  for(const key of ["cad","clearance","mesh","fea","plyStress","failure","laminate"]) assert.equal(s[key].status,"STALE");
});

test("M geometry produces finite derived values",()=>{
  const g=baseline.sizes.M;
  const d=derivedGeometry({
    tyre:{bsd:622,inflatedHeight:35},
    wheelbase:g.wheelbase_reference,
    chainstay:g.cs,
    bbDrop:g.bb_drop,
    crankLength:g.crank,
    forkOffset:g.fork_offset,
    headAngleDeg:g.ha
  });
  for(const v of Object.values(d)) assert.ok(Number.isFinite(v));
});

test("K75 stations interpolate finite dimensions",()=>{
  for(const s of [0,.1,.2,.35,.75,.9,1]){
    const k=k75SectionAt(baseline,s);
    assert.ok(k.length>0);
    assert.ok(k.thickness>0);
    assert.ok(Number.isFinite(k.relief));
  }
});
