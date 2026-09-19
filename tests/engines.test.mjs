import test from "node:test";
import assert from "node:assert/strict";
import {tsaiWu} from "../src/engines/failure.js";
import {mechanicalTrail,rearCentreHorizontal} from "../src/engines/geometry.js";
import {buildABD} from "../src/engines/clt.js";

const material={Xt:1500,Xc:1000,Yt:50,Yc:200,S:80,F12:-4.08248290463863e-6};
const cases=[
[100,10,5,0.12907461752405608],
[500,20,20,0.3208503419072274],
[-300,30,25,0.8711409422834953],
[800,-50,40,0.23659863237109052],
[1200,40,60,1.4905816411546913]
];
test("Tsai-Wu matches controlled VEDM synthetic known-answer cases",()=>{
  for(const [sigma1,sigma2,tau12,expected] of cases){
    const r=tsaiWu({sigma1,sigma2,tau12},material);assert.equal(r.ok,true);assert.ok(Math.abs(r.FI-expected)<1e-12);
  }
});
test("geometry primitives are finite",()=>{
  assert.ok(Number.isFinite(mechanicalTrail({headAngleDeg:72,forkOffset:50.5,wheelRadius:346})));
  assert.ok(rearCentreHorizontal({chainstay:418,bbDrop:75})>0);
});
test("symmetric 0/90 laminate produces ABD",()=>{
  const m={E1:130000,E2:9000,v12:.3,G12:4500};
  const abd=buildABD([{angle:0,thickness:.125,material:m},{angle:90,thickness:.125,material:m},{angle:90,thickness:.125,material:m},{angle:0,thickness:.125,material:m}]);
  assert.equal(abd.totalThickness,.5);assert.ok(Math.abs(abd.B[0][0])<1e-9);
});
