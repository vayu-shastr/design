import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const css=await readFile(new URL("../src/style.css",import.meta.url),"utf8");

test("workbench columns can scroll independently to their bottom content",()=>{
  assert.match(css,/\.dashboard-shell\{[^}]*min-height:0/s);
  assert.match(css,/\.left-rail,\.right-rail,\.centre-stage\{[^}]*min-height:0/s);
  assert.match(css,/\.left-rail,\.right-rail\{[^}]*overflow-y:auto/s);
  assert.match(css,/\.centre-stage\{[^}]*overflow-y:auto/s);
});

test("workbench scroll regions preserve usable bottom clearance",()=>{
  assert.match(css,/\.left-rail,\.right-rail\{[^}]*padding-bottom:48px/s);
  assert.match(css,/\.centre-stage\{[^}]*padding-bottom:48px/s);
  assert.match(css,/scrollbar-gutter:stable/);
});
