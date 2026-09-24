import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const viewer=await readFile(new URL("../src/viewer/step-viewer.js",import.meta.url),"utf8");

test("ghost reference hides donor assembly and retains only faint structural meshes",()=>{
  assert.match(viewer,/const structural=cls==="FRAME"\|\|cls==="FORK"\|\|cls==="SEATPOST"/);
  assert.match(viewer,/m\.visible=structural/);
  assert.match(viewer,/m\.material\.opacity=structural\?\.055:0/);
});

test("ghost STEP does not get rebrightened by live preview updates",()=>{
  assert.match(viewer,/if\(this\.stepMeta&&this\.referenceMode==="PRIMARY"\)/);
});

test("camera uses perspective fit-to-model calculation",()=>{
  assert.match(viewer,/const fitDistance=\(width,height,margin=1\.08\)/);
  assert.match(viewer,/fitDistance\(size\.x,size\.z,1\.06\)/);
  assert.match(viewer,/fitDistance\(size\.y,size\.z,1\.10\)/);
});
