import test from "node:test";
import assert from "node:assert/strict";
import baseline from "../config/ek75-baseline.json" with {type:"json"};
import {buildTubeProfile} from "../src/engines/tube-profile.js";
import {buildK75Loft,loftBlend,radialResampleProfile,loftToObj,loftToStl,loftToJson} from "../src/engines/tube-loft.js";

const start={x:100,y:0,z:100};
const end={x:520,y:0,z:410};

test("C1 and C2 blend functions close with zero endpoint slope",()=>{
  const h=1e-5;
  for(const mode of ["C1","C2"]){
    const d0=(loftBlend(h,mode)-loftBlend(0,mode))/h;
    const d1=(loftBlend(1,mode)-loftBlend(1-h,mode))/h;
    assert.ok(Math.abs(d0)<1e-3);
    assert.ok(Math.abs(d1)<1e-3);
  }
});

test("C2 blend has near-zero endpoint second derivative",()=>{
  const h=1e-3;
  const f0=(loftBlend(2*h,"C2")-2*loftBlend(h,"C2")+loftBlend(0,"C2"))/(h*h);
  const f1=(loftBlend(1,"C2")-2*loftBlend(1-h,"C2")+loftBlend(1-2*h,"C2"))/(h*h);
  assert.ok(Math.abs(f0)<.2);
  assert.ok(Math.abs(f1)<.2);
});

test("controlled K75 loft builds finite manifold side surface",()=>{
  const loft=buildK75Loft({baseline,start,end,continuity:"C2",ringCount:31,pointsPerRing:64});
  assert.equal(loft.ringCount,31);
  assert.equal(loft.pointsPerRing,64);
  assert.equal(loft.vertices.length,31*64*3);
  assert.equal(loft.indices.length,(31-1)*64*6);
  assert.ok(loft.surfaceAreaMm2>0);
  assert.ok(loft.vertices.every(Number.isFinite));
  assert.equal(loft.authorityMatch,true);
  assert.equal(loft.developmentOverride,false);
  assert.equal(loft.cadContinuityCertified,false);
});

test("loft ring centroids follow the requested straight centreline",()=>{
  const loft=buildK75Loft({baseline,start,end,continuity:"C2",ringCount:21,pointsPerRing:72});
  for(const ring of [loft.rings[0],loft.rings[10],loft.rings[20]]){
    const expected={
      x:start.x+(end.x-start.x)*ring.station,
      y:start.y+(end.y-start.y)*ring.station,
      z:start.z+(end.z-start.z)*ring.station
    };
    assert.ok(Math.hypot(ring.centroid.x-expected.x,ring.centroid.y-expected.y,ring.centroid.z-expected.z)<1e-6);
  }
});

test("radial profile resampling gives common correspondence",()=>{
  const a=buildTubeProfile({family:"KAMM_NACA",chord:62,thickness:17.7,lambda:.75});
  const b=buildTubeProfile({family:"SUPERELLIPSE",chord:58,thickness:28,exponent:2.8});
  const ra=radialResampleProfile(a,80),rb=radialResampleProfile(b,80);
  assert.equal(ra.length,80);assert.equal(rb.length,80);
  assert.ok(ra.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
  assert.ok(rb.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
});

test("development override is traceable and changes loft",()=>{
  const base=buildK75Loft({baseline,start,end,continuity:"C2",ringCount:31,pointsPerRing:64});
  const p=buildTubeProfile({family:"SUPERELLIPSE",chord:70,thickness:30,exponent:3});
  const dev=buildK75Loft({
    baseline,start,end,continuity:"C2",ringCount:31,pointsPerRing:64,
    override:{station:.35,profile:p,authorityMatch:false}
  });
  assert.equal(dev.authorityMatch,false);
  assert.equal(dev.developmentOverride,true);
  assert.ok(Math.abs(dev.surfaceAreaMm2-base.surfaceAreaMm2)>1);
  assert.ok(dev.controls.some(c=>c.authority==="DEVELOPMENT_OVERRIDE"));
});

test("twist changes vertex geometry without moving loft path centroids",()=>{
  const a=buildK75Loft({baseline,start,end,continuity:"C2",ringCount:15,pointsPerRing:48,twistDeg:0});
  const b=buildK75Loft({baseline,start,end,continuity:"C2",ringCount:15,pointsPerRing:48,twistDeg:25});
  assert.notDeepEqual(a.vertices.slice(-30),b.vertices.slice(-30));
  const ca=a.rings.at(-1).centroid,cb=b.rings.at(-1).centroid;
  assert.ok(Math.hypot(ca.x-cb.x,ca.y-cb.y,ca.z-cb.z)<1e-6);
});

test("OBJ STL and JSON exports are generated",()=>{
  const loft=buildK75Loft({baseline,start,end,ringCount:7,pointsPerRing:24});
  assert.match(loftToObj(loft),/o VELOXIS_K75_LOFT/);
  assert.match(loftToStl(loft),/solid VELOXIS_K75_LOFT/);
  assert.match(loftToJson(loft,{test:true}),/veloxis\.tube-loft\.export\.v1/);
});
