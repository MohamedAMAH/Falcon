import type { Settings } from "../shared/types.js";

export const occupations = [
  "Softwareentwickler",
  "Fachinformatiker Anwendungsentwicklung",
  "Data Scientist",
  "Data Engineer",
  "Machine Learning Engineer",
  "IT-Sicherheit",
  "DevOps Engineer",
  "Webentwickler",
  "IT-Support",
  "IT-Projektmanagement",
  "Wissenschaftlicher Mitarbeiter",
];
export const opportunities = [
  "Vollzeit",
  "Teilzeit",
  "Werkstudent",
  "Praktikum",
  "Abschlussarbeit",
  "Ausbildung",
] as const;
export const places = [
  "Dortmund",
  "Bochum",
  "Essen",
  "Duisburg",
  "Hagen",
  "Witten",
  "Unna",
  "Herne",
  "Gelsenkirchen",
  "Düsseldorf",
  "Köln",
  "Bonn",
  "Münster",
  "Berlin",
  "Hamburg",
  "München",
  "Frankfurt am Main",
  "Ruhrgebiet",
  "Nordrhein-Westfalen",
  "Deutschland",
];

const fastModels = {
  codex: { id: "gpt-6-luna", label: "GPT-6-Luna" },
  claude: { id: "haiku", label: "Haiku 5.5" },
};
const capableModels = {
  codex: { id: "gpt-6.2-sol", label: "GPT-6.2-Sol" },
  claude: { id: "sonnet", label: "Sonnet 5.5" },
};

export const modelDefaults = {
  models: fastModels,
  tailoringModels: fastModels,
  applyingModels: capableModels,
  inboxModels: fastModels,
};

const modelIds = ({ codex, claude }: typeof fastModels) => ({
  codex: codex.id,
  claude: claude.id,
});

export const cvReviewModels = modelIds(capableModels);

export const defaultSettings: Settings = {
  step: 0,
  setupStarted: false,
  provider: "codex",
  models: modelIds(modelDefaults.models),
  tailoringModels: modelIds(modelDefaults.tailoringModels),
  applyingModels: modelIds(modelDefaults.applyingModels),
  inboxModels: modelIds(modelDefaults.inboxModels),
  contextChars: 160_000,
  concurrency: 2,
  sources: [
    {
      id: "arbeitnow",
      label: "Arbeitnow",
      paid: false,
      enabled: true,
      budget: 0,
    },
    {
      id: "ba",
      label: "Bundesagentur für Arbeit",
      paid: false,
      enabled: true,
      budget: 0,
    },
    {
      id: "linkedin",
      label: "LinkedIn through Apify",
      paid: true,
      enabled: false,
      budget: 0,
    },
    {
      id: "indeed",
      label: "Indeed through Apify",
      paid: true,
      enabled: false,
      budget: 0,
    },
    {
      id: "stepstone",
      label: "StepStone through Apify",
      paid: true,
      enabled: false,
      budget: 0,
    },
  ],
  preferences: {
    occupations: [],
    opportunities: [],
    opportunityRequired: false,
    places: [],
    hoursMin: null,
    hoursMax: null,
    hoursRequired: false,
    intervalMinutes: 60,
    dealbreakers: [],
  },
  profile: {
    masters: {},
    approved: {},
    originalLanguage: "en",
    updatedAt: "",
    library: [],
    corrections: [],
    examples: [],
    pageLimit: 1,
    preferredLanguage: "posting",
  },
  answers: {
    availability: "",
    relativeWeeks: null,
    enrollment: "",
    authorization: "",
    weeklyHours: null,
    annualSalary: null,
    hourlySalary: null,
    examples: "ask",
    extra: {},
  },
  holidayRegion: "NW",
};
