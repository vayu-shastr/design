import test from "node:test";
import assert from "node:assert/strict";
import {buildKammTailProfile,kammProfileToCsv,kammProfileToDxf} from "../src/engines/kammtail.js";

test("Rev 5.3.9 K75 baseline reproduces parent chord and tail thickness",()=>{
  const p=buildKammTailProfile({retainedChord:62,maxThickness:17.7,lambda:.75,samples:120});
  assert.ok(Math.abs(p.parentChord-82.6666666667)<1e-6);
  assert.ok(Math.abs(p.tailThickness-9.21)<.02);
  assert.ok(Math.abs(p.computedMaxThickness-17.7)<.08);
});

test("Kamm-tail profile returns a valid closed section envelope",()=>{
  const p=buildKammTailProfile({retainedChord:60,maxThickness:20,lambda:.75});
  assert.ok(p.points.length>30);
  assert.ok(p.area>0);
  assert.ok(p.perimeter>0);
  assert.ok(p.centroid.x>0&&p.centroid.x<p.retainedChord);
  assert.ok(p.tailThickness>0&&p.tailThickness<p.maxThicknessInput);
});

test("Kamm-tail export formats contain usable coordinates",()=>{
  const p=buildKammTailProfile({retainedChord:62,maxThickness:17.7,lambda:.75});
  const csv=kammProfileToCsv(p);
  const dxf=kammProfileToDxf(p);
  assert.match(csv,/x_mm,y_mm/);
  assert.match(dxf,/LWPOLYLINE/);
  assert.match(dxf,/KAMMTAIL_PROFILE/);
});

test("invalid Kamm-tail inputs fail hard",()=>{
  assert.throws(()=>buildKammTailProfile({retainedChord:0,maxThickness:17.7,lambda:.75}));
  assert.throws(()=>buildKammTailProfile({retainedChord:62,maxThickness:17.7,lambda:0}));
  assert.throws(()=>buildKammTailProfile({retainedChord:62,maxThickness:100,lambda:.75}));
});
