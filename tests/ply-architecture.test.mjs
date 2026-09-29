import test from "node:test";
import assert from "node:assert/strict";
import {buildPlyArchitecture,comparePlyArchitectures,normalizePlyBookPayload} from "../src/engines/ply-architecture.js";

const current={
  schema:"VYNDI_PLY_BOOK_V1",configurationId:"R539-EK75",revision:"Rev-1",
  plies:[
    {id:"P1",patchId:"DTHT-P01",materialId:"MAT-A",orientationDeg:0,thicknessMm:.2,quantity:2,side:"BOTH",surface:"OML",clockingDeg:0,overlapMm:10,termination:"STAGGERED"},
    {id:"P2",patchId:"DTHT-P01",materialId:"MAT-A",orientationDeg:45,thicknessMm:.15,quantity:1,side:"BOTH",surface:"MID",clockingDeg:0,overlapMm:0,termination:"FULL"},
    {id:"P3",patchId:"BB-P01",materialId:"MAT-B",orientationDeg:90,thicknessMm:.25,quantity:1,side:"LEFT",surface:"IML",clockingDeg:0,overlapMm:5,termination:"FEATHERED"}
  ]
};

test("buildPlyArchitecture groups controlled plies by patch and expands quantity into physical stack layers",()=>{
  const a=buildPlyArchitecture(current);
  assert.equal(a.patchCount,2);
  assert.equal(a.totalPlyCount,4);
  assert.equal(a.totalNominalThicknessMm,0.8);
  assert.equal(a.patches[0].patchId,"DTHT-P01");
  assert.equal(a.patches[0].layers.length,3);
  assert.deepEqual(a.patches[0].orientationCounts,{0:2,45:1});
  assert.equal(a.patches[0].nominalThicknessMm,0.55);
});

test("normalizePlyBookPayload accepts a workspace-style payload without promoting unrelated state",()=>{
  const normalized=normalizePlyBookPayload({plyBook:current,patchAreas:{"DTHT-P01":1234},materialDensity:{"MAT-A":1.55}});
  assert.equal(normalized.plyBook.revision,"Rev-1");
  assert.equal(normalized.patchAreas["DTHT-P01"],1234);
  assert.equal(normalized.materialDensity["MAT-A"],1.55);
});

test("comparePlyArchitectures reports added, removed and materially changed controlled ply rows",()=>{
  const reference={...current,revision:"Rev-0.1",plies:[
    {...current.plies[0],thicknessMm:.18},
    current.plies[2],
    {id:"P0",patchId:"TT-P01",materialId:"MAT-A",orientationDeg:-45,thicknessMm:.15,quantity:1,side:"BOTH",surface:"OML",clockingDeg:0,overlapMm:0,termination:"FULL"}
  ]};
  const diff=comparePlyArchitectures(buildPlyArchitecture(current),buildPlyArchitecture(reference));
  assert.deepEqual(diff.added.map(x=>x.id),["P2"]);
  assert.deepEqual(diff.removed.map(x=>x.id),["P0"]);
  assert.equal(diff.changed.length,1);
  assert.equal(diff.changed[0].id,"P1");
  assert.equal(diff.status,"CHANGED");
});
