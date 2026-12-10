import { foldPlace } from "./places.js";
import type { SourceConfig } from "./types.js";

export const employers = {
  abb: ["ABB"],
  accenture: ["Accenture"],
  amazon: ["Amazon", "AWS", "Amazon Web Services"],
  apple: ["Apple"],
  atos: ["Atos", "Eviden"],
  bosch: ["Bosch", "Robert Bosch"],
  capgemini: ["Capgemini", "Sogeti"],
  celonis: ["Celonis"],
  databricks: ["Databricks"],
  deloitte: ["Deloitte"],
  ey: ["EY", "Ernst & Young"],
  google: ["Google"],
  ibm: ["IBM"],
  jetbrains: ["JetBrains"],
  kpmg: ["KPMG"],
  kuka: ["KUKA", "Swisslog"],
  materna: ["Materna"],
  meta: ["Meta"],
  microsoft: ["Microsoft"],
  nvidia: ["NVIDIA"],
  pwc: ["PwC", "PricewaterhouseCoopers"],
  sap: ["SAP"],
  servicenow: ["ServiceNow"],
  siemens: ["Siemens"],
  uber: ["Uber"],
  zalando: ["Zalando"],
  zeiss: ["ZEISS", "Carl Zeiss"],
} as const;

export type Employer = keyof typeof employers;

export function isEmployer(id: string): id is Employer {
  return Object.hasOwn(employers, id);
}

export const employerSources: SourceConfig[] = Object.entries(employers).map(
  ([id, [label]]) => ({ id, label, paid: false, enabled: true, budget: 0 }),
);

function companyName(value: string) {
  return foldPlace(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function favoriteEmployers(sources: readonly SourceConfig[]) {
  const enabled = new Set(
    sources
      .filter(({ enabled, id }) => enabled && isEmployer(id))
      .map(({ id }) => id),
  );
  const aliases = [...enabled].flatMap((id) =>
    isEmployer(id) ? employers[id].map(companyName) : [],
  );
  return (company: string, origins: readonly string[]) => {
    if (origins.some((id) => enabled.has(id))) return true;
    const name = companyName(company);
    return aliases.some(
      (alias) => name === alias || name.startsWith(alias + " "),
    );
  };
}
