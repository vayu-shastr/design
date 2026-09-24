import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const main=await readFile(new URL("../src/main.js",import.meta.url),"utf8");
const css=await readFile(new URL("../src/style.css",import.meta.url),"utf8");

test("analysis miniatures are generated from live preview geometry",()=>{
  assert.match(main,/function miniFrameSvg\(preview/);
  assert.match(main,/const tubes=preview\?\.tubes\|\|\[\]/);
  assert.match(main,/glyph\.innerHTML=miniFrameSvg\(latestPreview/);
});

test("malformed static boat-like SVG placeholder is removed",()=>{
  assert.doesNotMatch(css,/background-image:url\("data:image\/svg\+xml/);
  assert.match(css,/\.mini-frame-glyph svg\{width:100%;height:100%/);
});
