import type {Studies, StudiesCategory} from "@/types";

export function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

// Search by the company name, its responsible person, or words from both.
export function filterStudyCompanies<T extends {name?: string | null; responsable_name?: string | null}>(
  companies: T[],
  query: string,
): T[] {
  const terms = normalizeSearch(query).split(" ").filter(Boolean);
  if (terms.length === 0) return companies;

  return companies.filter((company) => {
    const searchable = normalizeSearch(`${company.name ?? ""} ${company.responsable_name ?? ""}`);
    return terms.every((term) => searchable.includes(term));
  });
}

const priorityGroups = [
  ["laboratorio", "analisis clinico", "analisis clinicos", "analisis clinico de laboratorio", "analisis clinicos de laboratorio"],
  ["radiografia", "radiografias"],
  ["electrocardiograma", "electrocardiogramas", "ecg"],
  ["electroencefalograma", "electroencefalogramas", "eeg"],
  ["audiometria", "audiometrias"],
  ["psicotecnico", "psicotecnicos"],
];

export function studyPriority(name: string) {
  const normalized = normalizeSearch(name).replace(/[-_]+/g, " ");
  const index = priorityGroups.findIndex((aliases) => aliases.includes(normalized));
  return index < 0 ? priorityGroups.length : index;
}

export const CONSENT_STUDY_TYPE = "Consentimiento informado";
export const HEIGHT_STUDY_TYPE = "Cuestionario para trabajadores en altura, conducción de vehículos y trabajos en espacios confinados";

export type StudyCatalogOption = {value: string; label: string; conflictingReport: boolean};
const specialDocuments = [
  {value: CONSENT_STUDY_TYPE, label: "Consentimiento informado (PDF)"},
  {value: HEIGHT_STUDY_TYPE, label: "Cuestionario de altura (PDF)"},
];

// The API persists study_type by name, not category ID. Do not invent study names
// or let two indistinguishable categories with different requirements be selected.
export function buildStudyCatalog(categories: StudiesCategory[]) {
  const groups = new Map<string, {option: StudyCatalogOption; report: boolean}>();
  for (const category of categories) {
    const name = category.name.trim();
    const key = normalizeSearch(name);
    if (!key) continue;
    const report = category.requires_report !== false;
    const existing = groups.get(key);
    if (existing) {
      if (report !== existing.report) existing.option.conflictingReport = true;
    } else {
      groups.set(key, {option: {value: name, label: name, conflictingReport: false}, report});
    }
  }
  // These two documents have dedicated PDF and uniqueness rules in the backend.
  // Keep them in their own group even if someone also creates them in the catalog.
  const documentNames = new Set(specialDocuments.map(({value}) => normalizeSearch(value)));
  const configured = [...groups.entries()]
    .filter(([key]) => !documentNames.has(key))
    .map(([, {option}]) => option)
    .sort((a, b) => studyPriority(a.value) - studyPriority(b.value) || a.label.localeCompare(b.label, "es"));
  const documents: StudyCatalogOption[] = specialDocuments
    .map(option => ({...option, conflictingReport: false}));
  return {configured, documents};
}

export function isSpecialStudyPdf(value: string) {
  return specialDocuments.some(option => option.value.toLowerCase() === value.trim().toLowerCase());
}

export function orderPatientStudies(studies: Studies[]): Studies[] {
  const chronological = studies.map((study) => {
    const timestamp = Date.parse(study.created_at ?? "");
    return {study, timestamp: Number.isFinite(timestamp) ? timestamp : Infinity};
  }).sort((a, b) => a.timestamp - b.timestamp);
  const groups = new Map<string, {priority: number; studies: Studies[]}>();
  for (const {study} of chronological) {
    const priority = studyPriority(study.study_type);
    const key = priority < priorityGroups.length
      ? `priority:${priority}`
      : `type:${normalizeSearch(study.study_type)}`;
    const group = groups.get(key);
    if (group) group.studies.push(study);
    else groups.set(key, {priority, studies: [study]});
  }
  return [...groups.values()].sort((a, b) => a.priority - b.priority).flatMap((group) => group.studies);
}
