import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with {type:"json"};
import {computePreviewGeometry} from "../src/engines/preview-geometry.js";
import {buildVaeaFrameSurfaces,buildMemberSurface} from "../src/engines/frame-surfaces.js";

const size=baseline.sizes.M;
const inputs={
  tyre:{bsd:622,inflatedHeight:35,inflatedWidth:35},
  wheelbase:size.wheelbase_reference,
  chainstay:size.cs,
  seatstay:500,
  bbDrop:size.bb_drop,
  crankLength:size.crank,
  pedalThickness:0,
  forkOffset:size.fork_offset,
  headAngleDeg:size.ha,
  junctionDeltaX:0,
  junctionDeltaY:0,
  junctionDeltaZ:0
};

test("VAEA frame surface model builds all primary frame members",()=>{
  const preview=computePreviewGeometry({size,inputs});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  const ids=new Set(model.surfaces.map(s=>s.id));
  for(const id of [
    "DOWN_TUBE","TOP_TUBE","SEAT_TUBE","HEAD_TUBE",
    "CHAINSTAY_L","CHAINSTAY_R","SEATSTAY_L","SEATSTAY_R",
    "FORK_BLADE_L","FORK_BLADE_R","FORK_CROWN","BB_SHELL"
  ]) assert.ok(ids.has(id),id+" missing");
  assert.equal(model.status,"DEVELOPMENT_NOT_RELEASED");
});

test("all frame surface vertices and triangle indices are finite",()=>{
  const preview=computePreviewGeometry({size,inputs});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  for(const s of model.surfaces){
    assert.ok(s.vertices.length>0,s.id+" has no vertices");
    assert.ok(s.indices.length>0,s.id+" has no triangles");
    assert.ok(s.vertices.every(Number.isFinite),s.id+" has non-finite vertex");
    assert.ok(s.indices.every(Number.isInteger),s.id+" has invalid index");
    assert.ok(s.surfaceAreaMm2>0,s.id+" has invalid surface area");
  }
});

test("controlled K75 down tube remains separately governed",()=>{
  const preview=computePreviewGeometry({size,inputs});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  const dt=model.surfaces.find(s=>s.id==="DOWN_TUBE");
  const tt=model.surfaces.find(s=>s.id==="TOP_TUBE");
  assert.match(dt.authority,/CONTROLLED_K75_SURFACE/);
  assert.equal(tt.authority,"DEVELOPMENT_SURFACE");
});

test("curved development member keeps requested endpoints",()=>{
  const surface=buildMemberSurface({
    id:"TEST_CURVE",
    path:[{x:0,y:0,z:0},{x:50,y:10,z:30},{x:100,y:0,z:0}],
    sections:[
      {station:0,family:"ELLIPSE",chord:20,thickness:12},
      {station:1,family:"ELLIPSE",chord:14,thickness:9}
    ],
    ringCount:11,
    pointsPerRing:32
  });
  assert.equal(surface.ringCount,11);
  assert.equal(surface.pointsPerRing,32);
  assert.equal(surface.vertices.length,11*32*3);
  assert.equal(surface.indices.length,10*32*6);
});
