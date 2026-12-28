const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const modulePath = path.join(__dirname, "../src/lib/studyOrder.ts");
// Match the existing unit-test workflow on Node 20; Node 22+ can also load TS directly.
let catalog;
if (Number(process.versions.node.split(".")[0]) >= 22) {
  catalog = require(modulePath);
} else {
  const ts = require("typescript");
  const compiled = ts.transpileModule(fs.readFileSync(modulePath, "utf8"), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020}
  }).outputText;
  const m = {exports:{}};
  new Function("module", "exports", compiled)(m, m.exports);
  catalog = m.exports;
}
const {buildStudyCatalog, CONSENT_STUDY_TYPE, HEIGHT_STUDY_TYPE, isSpecialStudyPdf, filterStudyCompanies} = catalog;
const category = (name, requires_report = true) => ({name, requires_report, image: ""});
const values = options => options.map(option => option.value);

test("only administration's configured study names are selectable as studies", () => {
  const {configured, documents} = buildStudyCatalog([
    category("Audiometrías", false), category("Electrocardiogramas"), category("Nueva categoría")
  ]);
  assert.deepEqual(values(configured), ["Electrocardiogramas", "Audiometrías", "Nueva categoría"]);
  assert.equal(configured.some(option => option.conflictingReport), false);
  assert.deepEqual(values(documents), [CONSENT_STUDY_TYPE, HEIGHT_STUDY_TYPE]);
});

test("renamed, added and removed entries are reflected without resurrecting legacy names", () => {
  const old = buildStudyCatalog([category("Radiografía"), category("Prueba anterior")]);
  const next = buildStudyCatalog([category("Prueba actual"), category("Espirometrías")]);
  assert.ok(values(old.configured).includes("Radiografía"));
  assert.deepEqual(new Set(values(next.configured)), new Set(["Prueba actual", "Espirometrías"]));
  assert.deepEqual(buildStudyCatalog([]).configured, []);
});

test("same-name duplicates are collapsed, conflicting report requirements are flagged", () => {
  const {configured} = buildStudyCatalog([
    category("Ergometrías", false), category("Ergometrías", true),
    category("Audiometrías", false), category(" audiometrias ", false),
    category("   "),
  ]);
  assert.equal(configured.length, 2);
  assert.equal(configured.find(option => option.value === "Ergometrías").conflictingReport, true);
  assert.equal(configured.find(option => option.value === "Audiometrías").conflictingReport, false);
  assert.equal(buildStudyCatalog([category("Ergometrías", true), category("Ergometrías", false)]).configured[0].conflictingReport, true);
  const renamed = buildStudyCatalog([category("Ergometrías", true), category("Ergometrías (sin informe)", false)]).configured;
  assert.deepEqual(values(renamed), ["Ergometrías", "Ergometrías (sin informe)"]);
  assert.ok(renamed.every(option => !option.conflictingReport));
});

test("the two dedicated PDF documents remain available exactly once", () => {
  const {configured, documents} = buildStudyCatalog([category(CONSENT_STUDY_TYPE), category(HEIGHT_STUDY_TYPE)]);
  assert.equal(configured.length, 0);
  assert.deepEqual(values(documents), [CONSENT_STUDY_TYPE, HEIGHT_STUDY_TYPE]);
  assert.ok(isSpecialStudyPdf(CONSENT_STUDY_TYPE));
  assert.ok(isSpecialStudyPdf(HEIGHT_STUDY_TYPE));
  assert.ok(isSpecialStudyPdf(" consentimiento informado "));
  assert.equal(isSpecialStudyPdf("Consentimiento Análisis con Drogas"), false);
});

const companies = [
  {id: "a", name: "Compañía Norte", responsable_name: "María Pérez"},
  {id: "b", name: "Servicios del Sur", responsable_name: "Juan Gómez"},
  {id: "c", name: "Agrícola Central", responsable_name: null},
  {id: "d", name: "Otra empresa"},
];

test("company search matches partial names and responsible people without case or accent sensitivity", () => {
  assert.deepEqual(filterStudyCompanies(companies, "COMPANIA").map(c => c.id), ["a"]);
  assert.deepEqual(filterStudyCompanies(companies, "  perez  maria ").map(c => c.id), ["a"]);
  assert.deepEqual(filterStudyCompanies(companies, "góm").map(c => c.id), ["b"]);
  assert.deepEqual(filterStudyCompanies(companies, "norte  maria").map(c => c.id), ["a"]);
  assert.deepEqual(filterStudyCompanies(companies, "AGRICOLA").map(c => c.id), ["c"]);
});

test("company search tolerates missing owners, preserves the list order and handles empty results", () => {
  assert.deepEqual(filterStudyCompanies(companies, "otra"), [companies[3]]);
  assert.deepEqual(filterStudyCompanies(companies, "inexistente"), []);
  assert.deepEqual(filterStudyCompanies([], "norte"), []);
  assert.deepEqual(filterStudyCompanies(companies, "   "), companies);
  assert.deepEqual(filterStudyCompanies(companies, "empresa"), [companies[3]]);
  assert.deepEqual(companies.map(c => c.id), ["a", "b", "c", "d"]);
});
