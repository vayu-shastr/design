import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with {type:"json"};
import {computePreviewGeometry} from "../src/engines/preview-geometry.js";

function makeInputs(ha){
  const size=baseline.sizes.M;
  return {
    tyre:{bsd:622,inflatedHeight:35,inflatedWidth:35},
    wheelbase:size.wheelbase_reference,
    chainstay:size.cs,
    seatstay:500,
    bbDrop:size.bb_drop,
    crankLength:size.crank,
    pedalThickness:0,
    forkOffset:size.fork_offset,
    headAngleDeg:ha,
    junctionDeltaX:0,
    junctionDeltaY:0,
    junctionDeltaZ:0
  };
}

test("head tube leans rearward as it rises in +X forward coordinates",()=>{
  const size=baseline.sizes.M;
  const g=computePreviewGeometry({size,inputs:makeInputs(size.ha)});
  assert.ok(g.nodes.headBottom.x>g.nodes.headTop.x,"lower HT must be forward of upper HT");
  assert.ok(g.nodes.headBottom.z<g.nodes.headTop.z,"lower HT must be below upper HT");
  const dx=g.nodes.headBottom.x-g.nodes.headTop.x;
  const dz=g.nodes.headTop.z-g.nodes.headBottom.z;
  const recovered=Math.atan2(dz,dx)*180/Math.PI;
  assert.ok(Math.abs(recovered-size.ha)<1e-9,`recovered HA ${recovered}`);
});

test("live head-angle input changes head-bottom location",()=>{
  const size=baseline.sizes.M;
  const g72=computePreviewGeometry({size,inputs:makeInputs(72)});
  const g74=computePreviewGeometry({size,inputs:makeInputs(74)});
  assert.ok(g74.nodes.headBottom.x<g72.nodes.headBottom.x,"steeper HA should reduce forward HT offset");
  assert.ok(g74.nodes.headBottom.z<g72.nodes.headBottom.z,"steeper HA should place lower HT slightly lower for fixed HT length");
  assert.equal(g74.dimensions.headAngleDeg,74);
});

test("front axle remains forward of the corrected lower head tube",()=>{
  const size=baseline.sizes.M;
  const g=computePreviewGeometry({size,inputs:makeInputs(size.ha)});
  assert.ok(g.nodes.front.x>g.nodes.headBottom.x);
});
