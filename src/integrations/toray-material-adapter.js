const TORAY_DATASHEET_AUTHORITY = "https://www.toraytac.com/resources/datasheets";
const TORAY_HOST = "www.toraytac.com";

function asNumberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asTextOrNull(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s ? s : null;
}

function requireText(value, label) {
  const s = asTextOrNull(value);
  if (!s) throw new Error(label + " is required.");
  return s;
}

function validateTorayUrl(value, label, { exact } = {}) {
  const raw = requireText(value, label);
  let url;
  try { url = new URL(raw); } catch { throw new Error(label + " must be a valid URL."); }
  if (url.protocol !== "https:" || url.hostname !== TORAY_HOST) {
    throw new Error(label + " must use the Toray datasheet authority.");
  }
  if (exact && raw !== exact) throw new Error(label + " must use the Toray datasheet authority.");
  return raw;
}

export function normalizeTorayMaterialRecord(record = {}) {
  const supplier = requireText(record.supplier, "Supplier");
  if (!/toray/i.test(supplier)) throw new Error("Supplier must identify Toray.");
  const materialSystem = requireText(record.materialSystem, "Material system");
  const datasheetUrl = validateTorayUrl(record.datasheetUrl, "Toray datasheet authority", { exact: TORAY_DATASHEET_AUTHORITY });
  const productUrl = record.productUrl ? validateTorayUrl(record.productUrl, "Toray product URL") : null;
  const datasheetRef = requireText(record.datasheetRef, "Toray datasheet reference");
  const evidenceId = requireText(record.evidenceId, "Evidence ID");
  const checkedAt = requireText(record.checkedAt, "Evidence verification timestamp");

  const normalized = {
    supplier, materialSystem,
    fibreBasis: asTextOrNull(record.fibreBasis),
    reinforcement: asTextOrNull(record.reinforcement),
    resinSystem: asTextOrNull(record.resinSystem),
    fawGm2: asNumberOrNull(record.fawGm2),
    resinContentPct: asNumberOrNull(record.resinContentPct),
    curedPlyThicknessMm: asNumberOrNull(record.curedPlyThicknessMm),
    densityGcm3: asNumberOrNull(record.densityGcm3),
    E1: asNumberOrNull(record.E1), E2: asNumberOrNull(record.E2), v12: asNumberOrNull(record.v12), G12: asNumberOrNull(record.G12),
    Xt: asNumberOrNull(record.Xt), Xc: asNumberOrNull(record.Xc), Yt: asNumberOrNull(record.Yt), Yc: asNumberOrNull(record.Yc),
    S: asNumberOrNull(record.S ?? record.S12), F12: asNumberOrNull(record.F12),
    cureCycle: asTextOrNull(record.cureCycle), TgC: asNumberOrNull(record.TgC),
    supplierCertificate: asTextOrNull(record.supplierCertificate),
    provenance: { datasheetUrl, productUrl, datasheetRef, evidenceId, checkedAt, sourceClass: "manufacturer", authority: "Toray Advanced Composites" },
  };

  const requiredSupplierEvidence = [normalized.fibreBasis, normalized.fawGm2, normalized.resinContentPct, normalized.curedPlyThicknessMm];
  normalized.status = requiredSupplierEvidence.every((v) => v !== null) ? "SUPPLIER_EVIDENCE_PARTIAL" : "SUPPLIER_EVIDENCE_INCOMPLETE";
  return Object.freeze(normalized);
}

export function toCalculatorMaterialCard(normalized) {
  if (!normalized?.provenance?.datasheetUrl) throw new Error("Normalized Toray provenance is required.");
  const card = {
    label: [normalized.supplier, normalized.materialSystem, normalized.fibreBasis, normalized.reinforcement].filter(Boolean).join(" · "),
    product: normalized.materialSystem, commercialPrepreg: normalized.materialSystem,
    resinSystem: normalized.resinSystem, resin: normalized.resinSystem,
    fibreBasis: normalized.fibreBasis, reinforcement: normalized.reinforcement,
    FAW: normalized.fawGm2, faw: normalized.fawGm2, resinContentPct: normalized.resinContentPct,
    curedPlyThickness: normalized.curedPlyThicknessMm, thickness: normalized.curedPlyThicknessMm,
    density: normalized.densityGcm3, densityGcm3: normalized.densityGcm3,
    E1: normalized.E1, E2: normalized.E2, v12: normalized.v12, G12: normalized.G12,
    Xt: normalized.Xt, Xc: normalized.Xc, Yt: normalized.Yt, Yc: normalized.Yc,
    S: normalized.S, S12: normalized.S, F12: normalized.F12,
    cureCycle: normalized.cureCycle, Tg: normalized.TgC,
    supplierCertificate: normalized.supplierCertificate, supplier: normalized.supplier, provenance: normalized.provenance,
  };
  card.cltReady = ["E1","E2","v12","G12","thickness"].every((key) => Number.isFinite(Number(card[key])) && Number(card[key]) > 0);
  card.failureReady = ["Xt","Xc","Yt","Yc","S"].every((key) => Number.isFinite(Number(card[key])) && Number(card[key]) > 0) && Number.isFinite(Number(card.F12));
  card.status = card.failureReady ? "SUPPLIER_CARD_READY_FOR_FAILURE_REVIEW" : card.cltReady ? "SUPPLIER_CARD_READY_FOR_CLT_FAILURE_INCOMPLETE" : "SUPPLIER_CARD_INCOMPLETE";
  return card;
}

export const TORAY_MATERIAL_AUTHORITIES = Object.freeze({
  datasheets: TORAY_DATASHEET_AUTHORITY,
  calculators: "https://www.toraytac.com/resources/Calculators",
});

export function createTorayMaterialImportBundle(id, record) {
  const materialId = requireText(id, "Material card ID");
  const normalized = normalizeTorayMaterialRecord(record);
  return {
    schema: "VYNDI_TORAY_MATERIAL_IMPORT_V1",
    source: "Toray Advanced Composites",
    generatedFrom: normalized.provenance,
    cards: { [materialId]: toCalculatorMaterialCard(normalized) },
  };
}
