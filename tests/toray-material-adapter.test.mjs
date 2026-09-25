import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTorayMaterialRecord,
  toCalculatorMaterialCard,
  createTorayMaterialImportBundle,
} from "../src/integrations/toray-material-adapter.js";
import { validateMaterial } from "../src/engines/clt.js";
import { strengthGate } from "../src/engines/failure.js";
import { qualifyMaterialCard } from "../src/engines/material-qualification.js";

const base = {
  supplier: "Toray Advanced Composites",
  materialSystem: "TC750",
  fibreBasis: "T700S 12K",
  reinforcement: "2x2 twill",
  fawGm2: 380,
  resinContentPct: 37,
  curedPlyThicknessMm: 0.364,
  resinSystem: "TC750 epoxy",
  E1: 64500,
  E2: 63800,
  v12: 0.04,
  G12: 4690,
  Xt: 1064,
  Xc: 792,
  Yt: 1027,
  Yc: 775,
  S: null,
  F12: null,
  cureCycle: "1 h @ 135 C",
  TgC: 140,
  datasheetUrl: "https://www.toraytac.com/resources/datasheets",
  productUrl: "https://www.toraytac.com/product-explorer/products/9QEa/TC750",
  datasheetRef: "TORAY_TC750_PDS_V1.0_2022/02/15",
  evidenceId: "TORAY-TC750-2026-09-25-001",
  checkedAt: "2026-09-25T10:30:00+05:30",
};

test("normalizes Toray supplier data without inventing missing values", () => {
  const n = normalizeTorayMaterialRecord(base);
  assert.equal(n.supplier, "Toray Advanced Composites");
  assert.equal(n.materialSystem, "TC750");
  assert.equal(n.S, null);
  assert.equal(n.F12, null);
  assert.equal(n.provenance.datasheetRef, "TORAY_TC750_PDS_V1.0_2022/02/15");
  assert.equal(n.status, "SUPPLIER_EVIDENCE_PARTIAL");
});

test("maps normalized Toray data directly into the existing CLT card contract", () => {
  const card = toCalculatorMaterialCard(normalizeTorayMaterialRecord(base));
  assert.deepEqual(
    { E1: card.E1, E2: card.E2, v12: card.v12, G12: card.G12, thickness: card.thickness },
    { E1: 64500, E2: 63800, v12: 0.04, G12: 4690, thickness: 0.364 },
  );
  assert.equal(validateMaterial(card).ok, true);
  assert.equal(card.cltReady, true);
});

test("failure engines stay blocked until Toray shear strength is supplied", () => {
  const card = toCalculatorMaterialCard(normalizeTorayMaterialRecord(base));
  assert.equal(strengthGate(card).ok, false);
  assert.ok(strengthGate(card).missing.includes("S"));
  assert.equal(card.failureReady, false);
});

test("material qualification consumes Toray adapter values and preserves missing evidence", () => {
  const card = toCalculatorMaterialCard(normalizeTorayMaterialRecord(base));
  const q = qualifyMaterialCard(card);
  assert.equal(q.cltReady, true);
  assert.equal(q.failureReady, false);
  assert.ok(q.missing.includes("S"));
  assert.equal(q.values.commercialPrepreg, "TC750");
  assert.equal(q.values.FAW, 380);
});

test("rejects untraceable or non-Toray datasheet provenance", () => {
  assert.throws(
    () => normalizeTorayMaterialRecord({ ...base, datasheetUrl: "https://example.com/tc750.pdf" }),
    /Toray datasheet authority/i,
  );
  assert.throws(
    () => normalizeTorayMaterialRecord({ ...base, datasheetRef: "" }),
    /datasheet reference/i,
  );
});

test("creates a material JSON bundle accepted by the existing workbench importer", () => {
  const bundle = createTorayMaterialImportBundle("TORAY_TC750_T700S_380", base);
  assert.equal(bundle.schema, "VYNDI_TORAY_MATERIAL_IMPORT_V1");
  assert.equal(bundle.cards.TORAY_TC750_T700S_380.E1, 64500);
  assert.equal(bundle.cards.TORAY_TC750_T700S_380.thickness, 0.364);
  assert.equal(bundle.cards.TORAY_TC750_T700S_380.provenance.datasheetRef, "TORAY_TC750_PDS_V1.0_2022/02/15");
});
