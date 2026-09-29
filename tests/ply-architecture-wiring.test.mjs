import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("Ply Architecture Studio is wired into the workbench shell",async()=>{
  const [html,main,style,suite]=await Promise.all([
    readFile(new URL("../index.html",import.meta.url),"utf8"),
    readFile(new URL("../src/main.js",import.meta.url),"utf8"),
    readFile(new URL("../src/style.css",import.meta.url),"utf8"),
    readFile(new URL("../src/engineering-suite.js",import.meta.url),"utf8")
  ]);
  assert.match(html,/id="openPlyArchitectureStudio"/);
  assert.match(html,/id="plyArchitectureStudio"/);
  assert.match(main,/initPlyArchitectureStudio/);
  assert.match(main,/plyArchitectureStudio\?\.render/);
  assert.match(style,/\.ply-architecture-room/);
  assert.match(suite,/patchAreas:\{\.\.\.patchAreas\}/);
});
