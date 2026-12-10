import {
  SETUP_STEP,
  type Settings,
  type SourceConfig,
  DEFAULT_CONCURRENCY,
} from "../shared/types.js";
import { employerSources } from "../shared/employers.js";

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
  cvModels: capableModels,
};

const modelIds = ({ codex, claude }: typeof fastModels) => ({
  codex: codex.id,
  claude: claude.id,
});

export const cvReviewModels = modelIds(capableModels);

export const xingSource: SourceConfig = {
  id: "xing",
  label: "XING",
  paid: false,
  enabled: true,
  budget: 0,
};

export const stellenwerkSource: SourceConfig = {
  id: "stellenwerk",
  label: "Stellenwerk",
  paid: false,
  enabled: true,
  budget: 0,
};

export const defaultSettings: Settings = {
  step: SETUP_STEP.approach,
  setupStarted: false,
  provider: "codex",
  models: modelIds(modelDefaults.models),
  tailoringModels: modelIds(modelDefaults.tailoringModels),
  applyingModels: modelIds(modelDefaults.applyingModels),
  inboxModels: modelIds(modelDefaults.inboxModels),
  cvModels: cvReviewModels,
  jev: { sorting: false, inbox: false },
  contextChars: 160_000,
  ...DEFAULT_CONCURRENCY,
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
    xingSource,
    stellenwerkSource,
    ...employerSources,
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
    places: [],
    intervalMinutes: 60,
  },
  profile: {
    masters: {},
    approved: {},
    originalLanguage: "en",
    updatedAt: "",
    library: [],
    corrections: [],
    examples: [],
    preferredLanguage: "posting",
  },
  answers: {
    availability: "",
    relativeWeeks: null,
    annualSalary: null,
    hourlySalary: null,
    useAdvertisedAnnualPay: true,
    useAdvertisedHourlyPay: true,
    examples: "ask",
    extra: {},
  },
};
