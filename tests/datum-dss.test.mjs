import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with {type:"json"};
import {computePreviewGeometry,EDITABLE_DATUMS} from "../src/engines/preview-geometry.js";
import {buildVaeaFrameSurfaces} from "../src/engines/frame-surfaces.js";

function makeInputs({drop=0,overrides={}}={}){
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
    headAngleDeg:size.ha,
    junctionDeltaX:0,
    junctionDeltaY:0,
    junctionDeltaZ:0,
    seatstayDropMm:drop,
    datumOverrides:overrides
  };
}

test("Datum Studio exposes major editable frame datums",()=>{
  const ids=new Set(EDITABLE_DATUMS.map(d=>d.id));
  for(const id of ["rear","front","bb","seatTop","headTop","headBottom","seatstayAttach","forkMid"]){
    assert.ok(ids.has(id),id+" datum missing");
  }
});

test("DSS+ drop moves seatstay attach down the seat-tube axis",()=>{
  const size=baseline.sizes.M;
  const base=computePreviewGeometry({size,inputs:makeInputs({drop:0})});
  const dss=computePreviewGeometry({size,inputs:makeInputs({drop:60})});
  assert.deepEqual(base.nodes.seatstayAttach,base.nodes.seatTop);
  const moved=Math.hypot(
    dss.nodes.seatstayAttach.x-dss.nodes.seatTop.x,
    dss.nodes.seatstayAttach.y-dss.nodes.seatTop.y,
    dss.nodes.seatstayAttach.z-dss.nodes.seatTop.z
  );
  assert.ok(Math.abs(moved-60)<1e-9);
  assert.ok(dss.nodes.seatstayAttach.z<dss.nodes.seatTop.z);
  assert.equal(dss.dimensions.seatstayDropMm,60);
});

test("local datum override moves only the selected base datum directly",()=>{
  const size=baseline.sizes.M;
  const base=computePreviewGeometry({size,inputs:makeInputs()});
  const moved=computePreviewGeometry({size,inputs:makeInputs({overrides:{bb:{x:5,y:-2,z:3}}})});
  assert.equal(moved.nodes.bb.x,base.nodes.bb.x+5);
  assert.equal(moved.nodes.bb.y,base.nodes.bb.y-2);
  assert.equal(moved.nodes.bb.z,base.nodes.bb.z+3);
  assert.deepEqual(moved.nodes.front,base.nodes.front);
  assert.deepEqual(moved.nodes.rear,base.nodes.rear);
});

test("DSS+ seatstay surfaces terminate at the dropped attach datum",()=>{
  const size=baseline.sizes.M;
  const preview=computePreviewGeometry({size,inputs:makeInputs({drop:55})});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  const ss=model.surfaces.find(s=>s.id==="SEATSTAY_L");
  assert.ok(ss);
  const upper=ss.path.at(-1);
  assert.ok(Math.abs(upper.z-preview.nodes.seatstayAttach.z)<1e-9);
  assert.ok(upper.z<preview.nodes.seatTop.z);
  assert.equal(model.architecture.seatstayDropMm,55);
});

test("VAEA TT and ST development surfaces preserve declared section ratios",()=>{
  const size=baseline.sizes.M;
  const preview=computePreviewGeometry({size,inputs:makeInputs({drop:45})});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  const tt=model.surfaces.find(s=>s.id==="TOP_TUBE");
  const st=model.surfaces.find(s=>s.id==="SEAT_TUBE");
  for(const c of tt.controls)assert.ok(Math.abs(c.chordMm/c.thicknessMm-3.2)<1e-9);
  for(const c of st.controls){
    assert.equal(c.family,"KAMM_NACA");
    assert.ok(Math.abs(c.chordMm/c.thicknessMm-3.0)<1e-9);
  }
  assert.match(model.architecture.topTube,/3\.2:1/);
  assert.match(model.architecture.seatTube,/3\.0:1/);
});
