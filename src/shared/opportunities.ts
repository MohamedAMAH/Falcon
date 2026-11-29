const types = {
  Vollzeit: ["Full-time", "Vollzeit", /\b(?:full[ -]?time|vollzeit)\b/i],
  Teilzeit: ["Part-time", "Teilzeit", /\b(?:part[ -]?time|teilzeit)\b/i],
  Minijob: [
    "Mini-job",
    "Minijob",
    /\b(?:mini[ -]?job\w*|geringfügige beschäftigung)\b/i,
  ],
  Midijob: ["Midi-job", "Midijob", /\b(?:midi[ -]?job\w*|übergangsbereich)\b/i],
  Aushilfe: [
    "Casual work",
    "Aushilfe",
    /\b(?:aushilfe\w*|per[ -]diem|casual (?:work|job|employment))\b/i,
  ],
  Saisonarbeit: [
    "Seasonal work",
    "Saisonarbeit",
    /\b(?:saisonarbeit\w*|saisonkraft|seasonal)\b/i,
  ],
  Unbefristet: [
    "Permanent",
    "Unbefristet",
    /\b(?:permanent|open[ -]ended|unbefristet\w*)\b/i,
  ],
  Befristet: [
    "Fixed-term",
    "Befristet",
    /\b(?:fixed[ -]term|temporary|befristet\w*)\b/i,
  ],
  "Kurzfristige Beschäftigung": [
    "Short-term employment",
    "Kurzfristige Beschäftigung",
    /\b(?:short[ -]term (?:work|employment)|kurzfristig\w* (?:beschäftigung|minijob))\b/i,
  ],
  Zeitarbeit: [
    "Agency work",
    "Zeitarbeit",
    /\b(?:agency (?:work|worker|employment)|zeitarbeit|leiharbeit|arbeitnehmerüberlassung)\b/i,
  ],
  "Freie Mitarbeit": [
    "Freelance",
    "Freie Mitarbeit",
    /\b(?:freelanc\w*|freie\w* mitarbeit\w*|honorarbasis)\b/i,
  ],
  Selbstständigkeit: [
    "Self-employed",
    "Selbstständigkeit",
    /(?:\bself[ -]employ\w*\b|(?:^|\s)selbst(?:st|t)ändig(?:keit)?\b|\bfreiberuflich\w*\b)/i,
  ],
  Projektarbeit: [
    "Project-based work",
    "Projektarbeit",
    /\b(?:project[ -]based|contractor|projektarbeit|projektmitarbeit|projektvertrag)\b/i,
  ],
  Beamtenstelle: [
    "Civil service",
    "Beamtenstelle",
    /\b(?:civil servant|civil service|beamtenstelle|beamtenverhältnis)\b/i,
  ],
  Werkstudent: [
    "Working student",
    "Werkstudent",
    /\b(?:werkstudent\w*|working[ -]student|student assistant|studentische hilfskraft)\b/i,
  ],
  Praktikum: [
    "Internship",
    "Praktikum",
    /\b(?:praktikum|praktika|praktikant\w*|internship|intern)\b/i,
  ],
  Ausbildung: [
    "Apprenticeship",
    "Ausbildung",
    /\b(?:ausbildung\w*|azubi|lehrstelle|apprentic\w*|vocational training)\b/i,
  ],
  "Duales Studium": [
    "Dual study",
    "Duales Studium",
    /\b(?:dual(?:es|e|en)? (?:studium|study|degree)|dualstudium)\b/i,
  ],
  Abschlussarbeit: [
    "Thesis placement",
    "Abschlussarbeit",
    /\b(?:abschlussarbeit\w*|bachelorarbeit\w*|masterarbeit\w*|thesis)\b/i,
  ],
  Traineeprogramm: [
    "Graduate program",
    "Traineeprogramm",
    /\b(?:trainee\w*|graduate (?:program\w*|scheme))\b/i,
  ],
  Promotionsstelle: [
    "Doctoral position",
    "Promotionsstelle",
    /\b(?:promotionsstelle\w*|doktorand\w*|doctoral (?:position|student)|ph\.?d\.? (?:position|student|candidate))\b/i,
  ],
  Freiwilligendienst: [
    "Voluntary service",
    "Freiwilligendienst",
    /\b(?:freiwilligendienst\w*|freiwilliges (?:soziales|ökologisches) jahr|fsj|föj|bfd|voluntary service)\b/i,
  ],
} as const;

export type Opportunity = keyof typeof types;

export const opportunityGroups: readonly {
  label: string;
  types: readonly Opportunity[];
}[] = [
  {
    label: "Work schedules",
    types: [
      "Vollzeit",
      "Teilzeit",
      "Minijob",
      "Midijob",
      "Aushilfe",
      "Saisonarbeit",
    ],
  },
  {
    label: "Study and early career",
    types: [
      "Werkstudent",
      "Praktikum",
      "Ausbildung",
      "Duales Studium",
      "Abschlussarbeit",
      "Traineeprogramm",
      "Promotionsstelle",
      "Freiwilligendienst",
    ],
  },
];

const primaryOrder: readonly Opportunity[] = [
  "Werkstudent",
  "Praktikum",
  "Duales Studium",
  "Abschlussarbeit",
  "Ausbildung",
  "Traineeprogramm",
  "Promotionsstelle",
  "Freiwilligendienst",
  "Vollzeit",
  "Teilzeit",
];
const keys = Object.keys(types) as Opportunity[];
const selectable = new Set(opportunityGroups.flatMap((group) => group.types));

export function preferredOpportunityTypes(types: readonly Opportunity[]) {
  return types.filter((type) => selectable.has(type));
}

export function opportunityLabel(type: Opportunity) {
  const [english, german] = types[type];
  return `${english} / ${german}`;
}

export function classifyOpportunities(...labels: string[]) {
  const text = labels.join("\n").replace(/[_‐‑–—]/g, "-");
  return keys.filter((type) => types[type][2].test(text));
}

export function primaryOpportunity(found: readonly Opportunity[]) {
  return primaryOrder.find((type) => found.includes(type)) ?? found[0] ?? null;
}

export function opportunitySearchTerms(selected: readonly Opportunity[]) {
  return [
    ...new Set(
      preferredOpportunityTypes(selected).flatMap((type) => {
        const [english, german] = types[type];
        return [english, german];
      }),
    ),
  ];
}
