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
