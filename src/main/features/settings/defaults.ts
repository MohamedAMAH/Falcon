import { modelDefaults } from "../../../shared/model-defaults.js";
import {
  SETUP_STEP,
  type Settings,
  type SourceConfig,
  DEFAULT_CONCURRENCY,
} from "../../../shared/types.js";
import { employerSources } from "../../../shared/employers.js";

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

const modelIds = ({ codex, claude }: typeof modelDefaults.models) => ({
  codex: codex.id,
  claude: claude.id,
});

export const cvReviewModels = modelIds(modelDefaults.cvModels);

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
