import { modelDefaults } from "../../shared/model-defaults";
import {
  subscriptionLabels,
  subscriptionProviders,
  subscriptionTarget,
  taskModelKey,
  type ApiTask,
} from "../../shared/model-api";
import {
  modelKeys,
  type Detection,
  type Provider,
  type Settings,
} from "../../shared/types";

type ModelKey = (typeof modelKeys)[number];

export const queueLimits = [
  { field: "concurrency", label: "Jobs sorted at once" },
  { field: "tailoringConcurrency", label: "Jobs tailored at once" },
  { field: "applyingConcurrency", label: "Applications at once" },
] as const;

const fields: Record<ModelKey, { label: string; hint: string }> = {
  models: {
    label: "Sorting",
    hint: "Checks how well each posting fits.",
  },
  tailoringModels: {
    label: "Tailoring",
    hint: "Adapts your CV and cover letter.",
  },
  applyingModels: {
    label: "Applying",
    hint: "Matches form questions to saved answers.",
  },
  inboxModels: {
    label: "Inbox matching",
    hint: "Links replies to your applications.",
  },
  cvModels: {
    label: "CV analysis and translation",
    hint: "Reads your CV and prepares its translation.",
  },
};

export function modelChoices(settings: Settings, detection?: Detection) {
  const { provider } = settings;
  const options = (detection?.models ?? []).map(({ id, label }) => ({
    value: id,
    label,
  }));
  return modelKeys.map((key) => {
    const preferred = modelDefaults[key][provider];
    const saved = settings[key][provider];
    const selected =
      options.find(({ value }) => value === saved) ??
      options.find(({ value }) => value === preferred.id) ??
      options[0];
    return {
      key,
      ...fields[key],
      options,
      value: selected?.value ?? saved,
      placeholder:
        selected?.label ?? (saved === preferred.id ? preferred.label : saved),
    };
  });
}

export function subscriptionModelChoices(
  settings: Settings,
  detections: Partial<Record<Provider, Detection>>,
) {
  return subscriptionProviders.flatMap((provider) => {
    const detection = detections[provider];
    if (detection?.signIn !== "subscription") return [];
    const choices = modelChoices({ ...settings, provider }, detection);
    const models = detection.models?.length
      ? detection.models
      : [
          ...new Map(
            choices.map(({ value, placeholder }) => [
              value,
              { id: value, label: placeholder },
            ]),
          ).values(),
        ];
    return [
      {
        provider,
        options: models.map(({ id, label }) => ({
          value: subscriptionTarget(provider, id),
          label: `${label} · ${subscriptionLabels[provider]}`,
        })),
        model: (task: ApiTask) =>
          subscriptionTarget(
            provider,
            choices.find(({ key }) => key === taskModelKey[task])!.value,
          ),
      },
    ];
  });
}

export function selectedModels(
  settings: Settings,
  choices: ReturnType<typeof modelChoices>,
) {
  const patch: Partial<Pick<Settings, ModelKey>> = {};
  for (const { key, value } of choices)
    patch[key] = { ...settings[key], [settings.provider]: value };
  return patch;
}
