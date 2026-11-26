export function posting(overrides = {}) {
  return {
    source: "fixture",
    externalId: "test",
    url: "https://jobs.example.com/test",
    route: null,
    title: "Software Engineer",
    company: "Example Systems",
    places: ["Dortmund"],
    mode: "hybrid",
    opportunity: "Vollzeit",
    hours: 40,
    postedAt: "2026-11-10T08:00:00.000Z",
    description: "Build and maintain data pipelines in Python.",
    sourceText: "Build and maintain data pipelines in Python.",
    complete: true,
    validThrough: null,
    ...overrides,
  };
}

export const lockedText =
  "Built the public metrics dashboard with Python and PostgreSQL.";
export const germanLockedText =
  "Entwickelte das öffentliche Kennzahlen-Dashboard mit Python und PostgreSQL.";
export function sampleProfile() {
  const en = {
    language: "en",
    firstName: "Alex",
    lastName: "Example",
    email: "alex@example.com",
    phone: "",
    location: "Dortmund, Germany",
    links: [{ label: "Portfolio", url: "https://example.com/portfolio" }],
    layout: { marginMm: 16, fontPt: 10 },
    sections: [
      {
        heading: "Experience",
        kind: "experience",
        entries: [
          {
            id: "locked",
            title: "Data Engineering Intern",
            subtitle: "North Example Lab · 2024",
            bullets: [lockedText],
            links: [],
            locked: true,
            mandatory: true,
          },
          {
            id: "support",
            title: "Technical Support Assistant",
            subtitle: "Example University · 2023",
            bullets: [
              "Resolved Windows support tickets and documented common fixes.",
            ],
            links: [],
            locked: false,
            mandatory: false,
          },
        ],
      },
      {
        heading: "Education",
        kind: "other",
        entries: [
          {
            id: "education",
            title: "M.Sc. Data Science",
            subtitle: "Example University · Enrolled since 2024",
            bullets: [],
            links: [],
            locked: true,
            mandatory: true,
          },
        ],
      },
    ],
  };
  const de = {
    ...en,
    language: "de",
    location: "Dortmund, Deutschland",
    sections: [
      {
        heading: "Berufserfahrung",
        kind: "experience",
        entries: [
          {
            ...en.sections[0].entries[0],
            title: "Praktikum im Data Engineering",
            subtitle: "North Example Lab · 2024",
            bullets: [germanLockedText],
          },
          {
            ...en.sections[0].entries[1],
            title: "Mitarbeit im technischen Support",
            subtitle: "Example University · 2023",
            bullets: [
              "Bearbeitete Windows-Supportanfragen und dokumentierte häufige Lösungen.",
            ],
          },
        ],
      },
      {
        heading: "Ausbildung",
        kind: "other",
        entries: [
          {
            ...en.sections[1].entries[0],
            subtitle: "Example University · Seit 2024 eingeschrieben",
          },
        ],
      },
    ],
  };
  return {
    masters: { en, de },
    approved: { en: true, de: true },
    originalLanguage: "en",
    updatedAt: "2026-11-10T12:00:00Z",
    pageLimit: 1,
    preferredLanguage: "posting",
    corrections: [],
    examples: [],
    chat: [],
    rules: [
      {
        id: "truth",
        text: "Use only skills and facts present in this sample profile.",
        approved: true,
      },
    ],
    library: [
      {
        heading: "Projects",
        kind: "projects",
        entries: [
          {
            id: "pipeline",
            title: "Open Transit Pipeline",
            subtitle: "Personal project · 2025",
            bullets: [
              "Built a Python data pipeline for public transit schedules.",
              "Added SQL checks for duplicate and missing records.",
            ],
            links: [],
            locked: false,
            mandatory: false,
          },
          {
            id: "testing",
            title: "Service Health Monitor",
            subtitle: "Personal project · 2025",
            bullets: [
              "Wrote TypeScript tests for HTTP uptime alerts.",
              "Documented recovery steps and false positives.",
            ],
            links: [],
            locked: false,
            mandatory: false,
          },
        ],
      },
    ],
  };
}

export const sortingCases = [
  {
    name: "English",
    expected: "Strong match",
    posting: posting({
      externalId: "en",
      description:
        "Build Python and PostgreSQL data pipelines for public transport. We value SQL validation and dashboard experience. Entry-level candidates welcome. Please apply in English.",
    }),
  },
  {
    name: "German",
    expected: "Strong match",
    posting: posting({
      externalId: "de",
      title: "Data Engineer",
      description:
        "Du entwickelst Datenpipelines mit Python und PostgreSQL. Kenntnisse in Datenvalidierung und SQL sind wichtig. Wir begrüßen Bewerbungen von Berufseinsteigerinnen und Berufseinsteigern. Bewerbung bitte auf Deutsch.",
    }),
  },
  {
    name: "Transferable skills",
    expected: "Possible match",
    posting: posting({
      externalId: "transfer",
      title: "Junior Data Platform Developer",
      description:
        "Build our Java and Kafka streaming platform. Prior Kafka or Java experience is preferred but is not a requirement. Equivalent skills in Python data pipelines or SQL are welcome; we provide training.",
    }),
  },
  {
    name: "Late requirement",
    expected: "Filtered out",
    decisive:
      "A current German medical license (Approbation) is mandatory and cannot be substituted.",
    posting: posting({
      externalId: "long",
      title: "Data Engineer for Clinical Operations",
      description:
        "Maintain Python and PostgreSQL data pipelines.\n" +
        "The engineering team maintains dashboards, validates public datasets, and collaborates with deployment staff.\n".repeat(
          38,
        ) +
        "A current German medical license (Approbation) is mandatory and cannot be substituted.",
    }),
  },
];

for (const item of sortingCases)
  item.posting.url = "https://jobs.example.com/" + item.posting.externalId;
