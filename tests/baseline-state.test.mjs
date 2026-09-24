import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with { type: "json" };
import {createState,invalidateFrom,markSolved} from "../src/engines/state.js";
import {derivedGeometry,k75SectionAt} from "../src/engines/geometry.js";
import {computePreviewGeometry} from "../src/engines/preview-geometry.js";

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
  for(const key of ["cad","clearance","mesh","fea","plyStress","failure","laminate","manufacturing","validation"]) assert.equal(s[key].status,"STALE");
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


function mInputs(overrides={}){
  const g=baseline.sizes.M;
  return {
    tyre:{bsd:622,inflatedHeight:35,inflatedWidth:35},
    wheelbase:g.wheelbase_reference,
    chainstay:g.cs,
    seatstay:500,
    bbDrop:g.bb_drop,
    crankLength:g.crank,
    forkOffset:g.fork_offset,
    junctionDeltaX:0,
    junctionDeltaY:0,
    junctionDeltaZ:0,
    ...overrides
  };
}

test("live preview wheelbase moves front axle immediately",()=>{
  const g=baseline.sizes.M;
  const a=computePreviewGeometry({size:g,inputs:mInputs()});
  const b=computePreviewGeometry({size:g,inputs:mInputs({wheelbase:g.wheelbase_reference+20})});
  assert.equal(b.nodes.front.x-a.nodes.front.x,20);
});

test("live preview BB drop moves BB vertically",()=>{
  const g=baseline.sizes.M;
  const a=computePreviewGeometry({size:g,inputs:mInputs()});
  const b=computePreviewGeometry({size:g,inputs:mInputs({bbDrop:g.bb_drop+5})});
  assert.ok(Math.abs((a.nodes.bb.z-b.nodes.bb.z)-5)<1e-9);
});

test("DT/HT preview junction follows X Y Z deltas exactly",()=>{
  const g=baseline.sizes.M;
  const a=computePreviewGeometry({size:g,inputs:mInputs()});
  const b=computePreviewGeometry({size:g,inputs:mInputs({junctionDeltaX:4,junctionDeltaY:3,junctionDeltaZ:7})});
  assert.ok(Math.abs((b.nodes.junction.x-a.nodes.junction.x)-4)<1e-9);
  assert.ok(Math.abs((b.nodes.junction.y-a.nodes.junction.y)-3)<1e-9);
  assert.ok(Math.abs((b.nodes.junction.z-a.nodes.junction.z)-7)<1e-9);
});

test("seatstay target is reflected by preview seat-cluster position",()=>{
  const g=baseline.sizes.M;
  const p=computePreviewGeometry({size:g,inputs:mInputs({seatstay:515})});
  const dx=p.nodes.seatTop.x-p.nodes.rear.x;
  const dz=p.nodes.seatTop.z-p.nodes.rear.z;
  assert.ok(Math.abs(Math.hypot(dx,dz)-515)<1e-6);
});

test("fork offset edit changes preview fork curvature point",()=>{
  const g=baseline.sizes.M;
  const a=computePreviewGeometry({size:g,inputs:mInputs()});
  const b=computePreviewGeometry({size:g,inputs:mInputs({forkOffset:g.fork_offset+8})});
  assert.notEqual(a.nodes.forkMid.x,b.nodes.forkMid.x);
  assert.notEqual(a.nodes.forkMid.z,b.nodes.forkMid.z);
});
