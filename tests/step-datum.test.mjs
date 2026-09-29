import test from "node:test";
import assert from "node:assert/strict";
import {detectWheelCentreDatums} from "../src/engines/step-datum.js";

function box(cx,cy,cz,xlen,ylen,zlen){
  return {min:{x:cx-xlen/2,y:cy-ylen/2,z:cz-zlen/2},max:{x:cx+xlen/2,y:cy+ylen/2,z:cz+zlen/2}};
}

test("detectWheelCentreDatums finds the two tyre centres instead of overall assembly extremes",()=>{
  const boxes=[
    box(126,25,235,777,60,585),
    box(597.0603,0,75,612,31,612),
    box(597.0603,0,75,692,35,692),
    box(597.0603,-14,75,633,3,633),
    box(-411.2165,0,75,612,31,612),
    box(-411.2165,0,75,692,35,692),
    box(-411.2165,14,75,633,3,633),
    box(0,0,480,80,60,520)
  ];
  const out=detectWheelCentreDatums(boxes);
  assert.equal(out.status,"DETECTED");
  assert.ok(Math.abs(out.rear.x-(-411.2165))<1e-3);
  assert.ok(Math.abs(out.front.x-597.0603)<1e-3);
  assert.ok(Math.abs(out.rear.z-75)<1e-6);
  assert.ok(Math.abs(out.front.z-75)<1e-6);
  assert.ok(Math.abs(out.wheelbaseMm-1008.2768)<1e-3);
});

test("detectWheelCentreDatums de-duplicates tyre and rim solids at the same axle",()=>{
  const boxes=[
    box(-400,0,70,692,35,692),
    box(-400,-14,70,633,3,633),
    box(-400,14,70,633,3,633),
    box(600,0,70,692,35,692),
    box(600,-14,70,633,3,633),
    box(600,14,70,633,3,633)
  ];
  const out=detectWheelCentreDatums(boxes);
  assert.equal(out.clusters.length,2);
  assert.equal(out.rear.x,-400);
  assert.equal(out.front.x,600);
});

test("detectWheelCentreDatums returns unavailable instead of inventing axle positions",()=>{
  const out=detectWheelCentreDatums([box(0,0,0,800,80,500),box(10,0,20,120,40,300)]);
  assert.equal(out.status,"UNAVAILABLE");
  assert.equal(out.rear,null);
  assert.equal(out.front,null);
});


test("STEP viewer uses detected wheel centres before bounding-box fallback",async()=>{
  const {readFile}=await import("node:fs/promises");
  const viewer=await readFile(new URL("../src/viewer/step-viewer.js",import.meta.url),"utf8");
  assert.match(viewer,/detectWheelCentreDatums/);
  assert.match(viewer,/WHEEL_CENTRE_TO_LIVE_PREVIEW/);
  assert.match(viewer,/wheelDatum\.status==="DETECTED"/);
});
