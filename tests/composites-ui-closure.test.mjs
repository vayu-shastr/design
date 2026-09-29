import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const [html,css,analysis]=await Promise.all([
  readFile(new URL("../index.html",import.meta.url),"utf8"),
  readFile(new URL("../src/style.css",import.meta.url),"utf8"),
  readFile(new URL("../src/analysis-studio.js",import.meta.url),"utf8")
]);

test("header launcher controls have a dedicated responsive nest instead of a forced vertical header-right stack",()=>{
  assert.match(html,/class="header-launchers"/);
  assert.match(css,/\.header-launchers\{/);
  assert.doesNotMatch(css,/\.header-right\{[^}]*flex-direction:column[^}]*\}/s);
});

test("Ply Architecture empty state spans the complete laminate stack area",()=>{
  assert.match(css,/\.ply-arch-stack \.ply-arch-empty\{[^}]*grid-column:1\s*\/\s*-1/s);
});

test("CLT resultant controls state engineering units explicitly",()=>{
  assert.match(html,/Nx \(N\/mm\)/);
  assert.match(html,/Ny \(N\/mm\)/);
  assert.match(html,/Nxy \(N\/mm\)/);
  assert.match(html,/Mx \(N\)/);
  assert.match(html,/My \(N\)/);
  assert.match(html,/Mxy \(N\)/);
});

test("Analysis Studio consumes live laminate analysis when imported ply screening is absent",()=>{
  assert.match(analysis,/screenLaminateAnalysis/);
  assert.match(analysis,/suite\.laminateAnalysis/);
  assert.match(analysis,/CLT SCREENING/);
});


test("CLT solve is scoped to one governed patch and side instead of mixing the full Ply Book",()=>{
  assert.match(html,/id="suiteCltPatch"/);
  assert.match(html,/id="suiteCltSide"/);
});


test("verified CAD to FEA patch mapping has an explicit controlled import path",()=>{
  assert.match(html,/id="suiteTraceMappingFile"/);
});
