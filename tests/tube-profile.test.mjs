import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTubeProfile,uniformWallEstimate,compareProfiles,
  profileToCsv,profileToDxf,profileToSvg,profileToJson,
  polygonEngineeringProperties,TUBE_PROFILE_PRESETS
} from "../src/engines/tube-profile.js";

test("premium K75 profile reproduces controlled baseline",()=>{
  const p=buildTubeProfile({family:"KAMM_NACA",chord:62,thickness:17.7,lambda:.75});
  assert.ok(Math.abs(p.parentChord-82.6666666667)<1e-6);
  assert.ok(Math.abs(p.tailThickness-9.21)<.02);
  assert.ok(p.area>0&&p.ix>0&&p.iy>0&&p.polarCentroid>0);
});

test("ellipse section properties agree with analytic area",()=>{
  const c=60,t=30;
  const p=buildTubeProfile({family:"ELLIPSE",chord:c,thickness:t,samples:400});
  const analytic=Math.PI*(c/2)*(t/2);
  assert.ok(Math.abs(p.area-analytic)/analytic<.001);
  assert.ok(Math.abs(p.centroid.x-c/2)<.02);
  assert.ok(Math.abs(p.centroid.y)<.02);
});

test("superellipse and rotated profile remain finite",()=>{
  const p=buildTubeProfile({family:"SUPERELLIPSE",chord:58,thickness:28,exponent:2.8,rotationDeg:17});
  for(const key of ["area","perimeter","ix","iy","i1","i2","principalAngleDeg"])assert.ok(Number.isFinite(p[key]));
  assert.ok(p.bounds.width>0&&p.bounds.height>0);
});

test("uniform-wall mass estimate is dimensionally consistent",()=>{
  const p=buildTubeProfile({family:"ELLIPSE",chord:50,thickness:30});
  const e=uniformWallEstimate(p,{wallThicknessMm:2.5,densityGcm3:1.55});
  assert.ok(Math.abs(e.massPerMetreG-e.wallAreaMm2*1.55)<1e-9);
  assert.equal(e.approximation,"THIN_WALL_UNIFORM");
});

test("A/B comparison returns engineering deltas",()=>{
  const a=buildTubeProfile({family:"ELLIPSE",chord:50,thickness:30});
  const b=buildTubeProfile({family:"SUPERELLIPSE",chord:50,thickness:30,exponent:3});
  const d=compareProfiles(a,b);
  assert.ok(Number.isFinite(d.areaDeltaPct));
  assert.ok(Number.isFinite(d.ixDeltaPct));
  assert.ok(Number.isFinite(d.iyDeltaPct));
});

test("premium exports contain profile geometry",()=>{
  const p=buildTubeProfile({family:"KAMM_NACA",chord:62,thickness:17.7,lambda:.75});
  assert.match(profileToCsv(p),/x_mm,y_mm/);
  assert.match(profileToDxf(p),/VELOXIS_TUBE_PROFILE/);
  assert.match(profileToSvg(p),/<svg/);
  assert.match(profileToJson(p,{test:true}),/veloxis\.tube-profile\.export\.v1/);
});

test("preset library contains controlled and development presets",()=>{
  assert.equal(TUBE_PROFILE_PRESETS.K75_CONTROLLED.status,"CONTROLLED_REFERENCE");
  assert.equal(TUBE_PROFILE_PRESETS.KAMM_SLENDER_DEV.status,"DEVELOPMENT_ONLY");
});

test("polygon properties fail hard on degenerate geometry",()=>{
  assert.throws(()=>polygonEngineeringProperties([{x:0,y:0},{x:1,y:0},{x:2,y:0}]));
});
