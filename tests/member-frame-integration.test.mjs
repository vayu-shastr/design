import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with {type:"json"};
import {buildTubeProfile} from "../src/engines/tube-profile.js";
import {computePreviewGeometry} from "../src/engines/preview-geometry.js";
import {buildVaeaFrameSurfaces} from "../src/engines/frame-surfaces.js";
import {
  FRAME_MEMBER_LIBRARY,
  canonicalMemberId,
  createMemberDrafts,
  memberSectionSpec,
  updateMemberDraft,
  withMemberSectionOverride
} from "../src/engines/member-profiles.js";

function sizeInputs(size){
  return {
    tyre:{bsd:622,inflatedHeight:35,inflatedWidth:35},
    wheelbase:size.wheelbase_reference,
    chainstay:size.cs,
    seatTubeLength:size.seat_tube,
    bbDrop:size.bb_drop,
    crankLength:size.crank,
    pedalThickness:0,
    forkOffset:size.fork_offset,
    headAngleDeg:size.ha,
    junctionDeltaX:0,
    junctionDeltaY:0,
    junctionDeltaZ:0,
    seatstayDropMm:0,
    datumOverrides:{}
  };
}

test("every selectable member has a distinct finite reference section",()=>{
  const signatures=new Set();
  for(const member of Object.keys(FRAME_MEMBER_LIBRARY)){
    const p=memberSectionSpec(member,.35,baseline);
    assert.ok(Number.isFinite(p.chord)&&p.chord>0,member+" chord");
    assert.ok(Number.isFinite(p.thickness)&&p.thickness>0,member+" thickness");
    signatures.add([p.family,p.chord.toFixed(2),p.thickness.toFixed(2)].join(":"));
  }
  assert.ok(signatures.size>=6,"member editor collapsed to a constant profile");
  assert.equal(canonicalMemberId("CHAINSTAY_L"),"CHAINSTAY");
  assert.equal(canonicalMemberId("FORK_BLADE_R"),"FORK");
});

test("member drafts are independent and local override injection preserves end controls",()=>{
  const drafts=createMemberDrafts(baseline,.35);
  assert.notDeepEqual(drafts.TOP_TUBE.profile,drafts.SEAT_TUBE.profile);
  const changed=updateMemberDraft(drafts,"TOP_TUBE",{
    ...drafts.TOP_TUBE,
    profile:{...drafts.TOP_TUBE.profile,chord:92},
    dirty:true
  });
  assert.equal(changed.TOP_TUBE.profile.chord,92);
  assert.deepEqual(changed.DOWN_TUBE,drafts.DOWN_TUBE);
  assert.deepEqual(changed.SEAT_TUBE,drafts.SEAT_TUBE);
  const sections=FRAME_MEMBER_LIBRARY.TOP_TUBE.sections;
  const profile=buildTubeProfile({family:"SUPERELLIPSE",chord:92,thickness:31,exponent:3});
  const edited=withMemberSectionOverride("TOP_TUBE",sections,{station:.35,profile,authorityMatch:false});
  assert.equal(edited.length,3);
  assert.equal(edited[0].station,0);
  assert.equal(edited.at(-1).station,1);
  assert.equal(edited.find(s=>s.station===.35).chord,92);
});

test("selected-member override changes that member without changing the controlled down tube",()=>{
  const size=baseline.sizes.M;
  const preview=computePreviewGeometry({size,inputs:sizeInputs(size)});
  const base=buildVaeaFrameSurfaces({baseline,preview});
  const profile=buildTubeProfile({family:"SUPERELLIPSE",chord:96,thickness:34,exponent:3});
  const edited=buildVaeaFrameSurfaces({
    baseline,
    preview,
    memberOverrides:{TOP_TUBE:{station:.5,profile,authorityMatch:false}}
  });
  const surface=(model,id)=>model.surfaces.find(s=>s.id===id);
  const area=(model,id)=>surface(model,id).surfaceAreaMm2;
  assert.ok(Math.abs(area(edited,"TOP_TUBE")-area(base,"TOP_TUBE"))>100);
  assert.equal(area(edited,"DOWN_TUBE"),area(base,"DOWN_TUBE"));
  assert.deepEqual(surface(edited,"DOWN_TUBE").controls,surface(base,"DOWN_TUBE").controls);
  assert.deepEqual(surface(edited,"DOWN_TUBE").vertices,surface(base,"DOWN_TUBE").vertices);
  assert.deepEqual(surface(edited,"DOWN_TUBE").indices,surface(base,"DOWN_TUBE").indices);
  assert.notDeepEqual(surface(edited,"TOP_TUBE").vertices,surface(base,"TOP_TUBE").vertices);
});

test("development frame includes seatpost and monocoque junction envelopes",()=>{
  const size=baseline.sizes.M;
  const preview=computePreviewGeometry({size,inputs:sizeInputs(size)});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  assert.ok(model.surfaces.some(s=>s.id==="SEATPOST"));
  const blends=model.surfaces.filter(s=>s.role==="JUNCTION_BLEND");
  assert.ok(blends.length>=5);
  assert.ok(blends.every(s=>s.authority==="DEVELOPMENT_BLEND_ENVELOPE"));
  assert.match(model.exactCadSource,/STEP_REQUIRED/);
});

test("T47i bottom bracket uses the controlled 85.5 mm shell and truncates member paths at its housing",()=>{
  const size=baseline.sizes.M;
  const preview=computePreviewGeometry({size,inputs:sizeInputs(size)});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  const bb=model.surfaces.find(s=>s.id==="BB_SHELL");
  assert.ok(bb,"BB component missing");
  assert.equal(bb.role,"BB_COMPONENT");
  assert.equal(bb.standard,"T47_INTERNAL");
  assert.equal(bb.shellWidthMm,85.5);
  assert.equal(bb.threadNominalDiameterMm,47);
  assert.equal(bb.threadPitchMm,1);
  assert.equal(bb.path[1].y-bb.path[0].y,85.5);
  assert.ok(bb.housingOuterDiameterMm>bb.threadNominalDiameterMm);
  const dt=model.surfaces.find(s=>s.id==="DOWN_TUBE");
  const st=model.surfaces.find(s=>s.id==="SEAT_TUBE");
  const csL=model.surfaces.find(s=>s.id==="CHAINSTAY_L");
  const radial=p=>Math.hypot(p.x-preview.nodes.bb.x,p.z-preview.nodes.bb.z);
  assert.ok(Math.abs(radial(dt.path[0])-bb.housingOuterDiameterMm/2)<1e-8);
  assert.ok(Math.abs(radial(st.path[0])-bb.housingOuterDiameterMm/2)<1e-8);
  assert.equal(csL.path.at(-1).y,-42.75);
  assert.equal(model.architecture.bottomBracket.exactClosure,"CAD_BOOLEAN_AND_G2_BLEND_REQUIRED");
});

test("STEP-matched straight 1-1/8 headset includes both bearing cartridges and crown-seat transition",()=>{
  const size=baseline.sizes.M;
  const preview=computePreviewGeometry({size,inputs:sizeInputs(size)});
  const model=buildVaeaFrameSurfaces({baseline,preview});
  const upper=model.surfaces.find(s=>s.id==="HEADSET_UPPER_BEARING");
  const lower=model.surfaces.find(s=>s.id==="HEADSET_LOWER_BEARING");
  const steerer=model.surfaces.find(s=>s.id==="FORK_STEERER");
  const headTube=model.surfaces.find(s=>s.id==="HEAD_TUBE");
  assert.ok(upper&&lower&&steerer,"headset component set is incomplete");
  assert.equal(model.architecture.headset.standard,"IS42/28.6 | IS42/30");
  assert.equal(model.architecture.headset.type,"INTEGRATED_STRAIGHT_1_1_8");
  assert.equal(upper.position,"UPPER");
  assert.equal(upper.outerDiameterMm,41.8);
  assert.equal(upper.innerDiameterMm,30.15);
  assert.equal(upper.axialWidthMm,8);
  assert.equal(upper.interfaceDiameterMm,28.6);
  assert.equal(lower.position,"LOWER");
  assert.equal(lower.outerDiameterMm,41.8);
  assert.equal(lower.innerDiameterMm,30.15);
  assert.equal(lower.axialWidthMm,8);
  assert.equal(lower.interfaceDiameterMm,30);
  assert.equal(upper.supplierStatus,"UNFROZEN");
  assert.equal(lower.supplierStatus,"UNFROZEN");
  assert.deepEqual(headTube.path,[preview.nodes.headBottom,preview.nodes.headTop]);
  assert.equal(steerer.controls[0].chordMm,30);
  assert.equal(steerer.controls.at(-1).chordMm,28.6);
  assert.equal(model.architecture.headset.forkSteerer.outerDiameterMm,28.6);
  assert.equal(model.architecture.headset.forkSteerer.form,"STRAIGHT");
  assert.ok(FRAME_MEMBER_LIBRARY.HEAD_TUBE.sections[0].thickness>lower.outerDiameterMm);
  assert.ok(FRAME_MEMBER_LIBRARY.HEAD_TUBE.sections.at(-1).thickness>upper.outerDiameterMm);
  assert.equal(model.architecture.headset.exactClosure,"SUPPLIER_DRAWING_AND_NATIVE_CAD_SEAT_VALIDATION_REQUIRED");
});

test("frame sizes regenerate true node geometry instead of reusing one frame",()=>{
  const xs=baseline.sizes.XS,xl=baseline.sizes.XL;
  const a=computePreviewGeometry({size:xs,inputs:sizeInputs(xs)});
  const b=computePreviewGeometry({size:xl,inputs:sizeInputs(xl)});
  const seatLength=preview=>Math.hypot(
    preview.nodes.seatTop.x-preview.nodes.bb.x,
    preview.nodes.seatTop.y-preview.nodes.bb.y,
    preview.nodes.seatTop.z-preview.nodes.bb.z
  );
  assert.ok(Math.abs(seatLength(a)-xs.seat_tube)<1e-6);
  assert.ok(Math.abs(seatLength(b)-xl.seat_tube)<1e-6);
  assert.notEqual(a.nodes.headTop.x,b.nodes.headTop.x);
  assert.notEqual(a.nodes.headTop.z,b.nodes.headTop.z);
  assert.notEqual(a.nodes.front.x,b.nodes.front.x);
});
