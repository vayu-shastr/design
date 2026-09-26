import test from "node:test";
import assert from "node:assert/strict";
import {screenPlySamples,adjustmentGuidance} from "../src/engines/ply-screening.js";
const strengths={Xt:1000,Xc:800,Yt:50,Yc:150,S:70,F12:0};
const source={configuration:"R539-EK75",size:"M",cad_file:"frame.step",geometry_fingerprint:"sha",mesh_fingerprint:"mesh",load_case:"braking",material_revision:"coupon-1",solver:"Simcenter",units:"MPa"};
const expected={configuration:"R539-EK75",size:"M",cadFile:"frame.step",cadSha256:"sha"};
const sample=(region,sigma1)=>({region,ply:"P1",element_id:"E42",strength_source:"coupon-1",stress:{sigma1,sigma2:0,tau12:0},strength:strengths});
test("existing Tsai-Wu and Hashin engines govern imported ply samples",()=>{
  const result=screenPlySamples({source,plies:[sample("TT",100),sample("HT-DT",1000)]},expected);
  assert.equal(result.worst.region,"HT-DT");
  assert.ok(Math.abs(result.peak-1)<1e-10);
  assert.match(adjustmentGuidance(result.worst),/fibre tension/);
});
test("source mismatch and missing strength interaction are blocked",()=>{
  assert.throws(()=>screenPlySamples({source,plies:[sample("HT-DT",1000)]},{...expected,cadSha256:"other"}),/does not match/);
  assert.throws(()=>screenPlySamples({source,plies:[{...sample("HT-DT",1000),strength:{...strengths,F12:null}}]},expected),/F12/);
});
