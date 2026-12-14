import {
  apiModelIdentity,
  apiModelInfo,
  apiProviderNames,
  apiTasks,
  readSubscriptionTarget,
  routeEffortLevels,
  subscriptionLabels,
  supportsApiTask,
  type ApiTask,
} from "../../../shared/model-api.js";
import { modelDefaults } from "../../../shared/model-defaults.js";
import { cvSetupIssue, setupApplying } from "../../../shared/setup-cv.js";
import {
  MAX_CONCURRENCY,
  modelKeys,
  ONBOARDING_COMPLETE,
  SETUP_STEP,
  type Detection,
  type Provider,
  type Settings,
} from "../../../shared/types.js";
import type { ModelApi } from "../../integrations/models/model-api.js";
import { now, type Store } from "../../storage/store.js";

export function checkSubscriptionTarget(
  selection: NonNullable<ReturnType<typeof readSubscriptionTarget>>,
  detections: Partial<Record<Provider, Detection>>,
  settings: Settings,
) {
  const { provider, model } = selection;
  const attached = detections[provider];
  if (attached?.signIn !== "subscription")
    throw new Error(
      `Sign in to ${subscriptionLabels[provider]} and check again.`,
    );
  if (
    model &&
    !(attached.models?.length
      ? attached.models.some(({ id }) => id === model)
      : modelKeys.some(
          (key) =>
            settings[key][provider] === model ||
            modelDefaults[key][provider].id === model,
        ))
  )
    throw new Error(
      `Choose a model from the current ${subscriptionLabels[provider]} list.`,
    );
}

export function patchSettings(
  store: Store,
  modelApi: Pick<ModelApi, "catalog">,
  decrypt: (id: string) => string | null,
  patch: Partial<Settings>,
) {
  const current = store.settings();
  if (
    current.step === ONBOARDING_COMPLETE &&
    patch.step !== undefined &&
    patch.step !== ONBOARDING_COMPLETE
  )
    throw new Error(
      "Setup is already complete. Use the sidebar to make changes.",
    );
  const updated = { ...current, ...patch };
  if (patch.archiveAfterDays !== undefined &&
    (!Number.isSafeInteger(patch.archiveAfterDays) || patch.archiveAfterDays < 0))
    throw new Error("Choose an archive age in whole days.");
  if (patch.modelApi)
    updated.modelApi = { ...current.modelApi, ...patch.modelApi };
  const providers = store.get<Partial<Record<Provider, Detection>>>(
    "providers",
    {},
  );
  if (patch.modelApi !== undefined) {
    const config = patch.modelApi;
    if (!config || typeof config !== "object" || Array.isArray(config))
      throw new Error("Check the API routing settings.");
    for (const [provider, limits] of Object.entries(config.spending ?? {})) {
      if (!["openai", "anthropic"].includes(provider) || !limits ||
        [limits.dailyCents, limits.monthlyCents].some((amount) =>
          amount !== undefined && (!Number.isSafeInteger(amount) || amount < 0)))
        throw new Error("Set API spending limits in whole US cents.");
    }
    const catalog = modelApi.catalog();
    for (const [task, route] of Object.entries(config.routes ?? {})) {
      if (
        !apiTasks.some((item) => item.task === task) ||
        !route ||
        route.primary === route.fallback
      )
        throw new Error("Choose a different fallback model for this task.");
      const saved = current.modelApi?.routes?.[task as ApiTask];
      if (
        route.effort !== undefined &&
        (route.primary !== saved?.primary || route.effort !== saved?.effort) &&
        !routeEffortLevels(route.primary, catalog, providers).includes(
          route.effort,
        )
      )
        throw new Error(
          "Choose an effort level supported by the selected model.",
        );
      const targets =
        route.fallback === undefined
          ? [route.primary]
          : [route.primary, route.fallback];
      for (const target of targets) {
        const selection = readSubscriptionTarget(target, updated.provider);
        if (selection) {
          if (
            selection.model &&
            target !== saved?.primary &&
            target !== saved?.fallback
          )
            checkSubscriptionTarget(selection, providers, updated);
          continue;
        }
        const model = apiModelIdentity(target);
        if (!model) throw new Error("Choose an available API model.");
        const info = apiModelInfo(target, catalog);
        if (
          (!info || !supportsApiTask(info, task as ApiTask)) &&
          target !== saved?.primary &&
          target !== saved?.fallback
        )
          throw new Error("Choose an API model that supports this task.");
        if (
          !decrypt(model.provider) &&
          !Object.values(current.modelApi?.routes ?? {}).some(
            (saved) => saved.primary === target || saved.fallback === target,
          )
        )
          throw new Error(
            `Save an API key for ${apiProviderNames[model.provider]} first.`,
          );
      }
    }
  }
  if (patch.jev) {
    if (
      typeof patch.jev.sorting !== "boolean" ||
      typeof patch.jev.inbox !== "boolean"
    )
      throw new Error("Check the Jev settings before saving.");
    if ((patch.jev.sorting || patch.jev.inbox) && !decrypt("typesafe"))
      throw new Error("Save a Jev API key before turning Jev on.");
  }
  for (const provider of ["codex", "claude"] as const) {
    for (const key of modelKeys) {
      const model = updated[key][provider];
      if (
        model !== current[key][provider] &&
        !providers[provider]?.models?.some((option) => option.id === model)
      )
        throw new Error("Choose a model from the subscription’s current list.");
    }
  }
  if (
    !["codex", "claude"].includes(updated.provider) ||
    typeof updated.setupStarted !== "boolean" ||
    !Number.isInteger(updated.step) ||
    updated.step < 0 ||
    updated.step > ONBOARDING_COMPLETE ||
    (Object.keys(MAX_CONCURRENCY) as (keyof typeof MAX_CONCURRENCY)[]).some(
      (field) =>
        !Number.isInteger(updated[field]) ||
        updated[field] < 1 ||
        updated[field] > MAX_CONCURRENCY[field],
    ) ||
    !Number.isInteger(updated.contextChars) ||
    updated.contextChars < 1000 ||
    updated.contextChars > 2_000_000 ||
    !Number.isInteger(updated.preferences.intervalMinutes) ||
    updated.preferences.intervalMinutes < 15 ||
    !["posting", "en", "de"].includes(updated.profile.preferredLanguage)
  ) {
    throw new Error("Check the settings values before saving.");
  }
  if (
    current.step === SETUP_STEP.documents &&
    updated.step > SETUP_STEP.documents
  ) {
    const drafts = store.setupDrafts();
    const { mode, coverLetter } = setupApplying(
      current.profile,
      drafts.applying,
    );
    const issue = cvSetupIssue(
      store.documents(),
      current.profile,
      drafts.cv,
      mode,
    );
    if (issue) throw new Error(issue);
    updated.profile = {
      ...updated.profile,
      cvMode: mode === "tailored" ? "latex" : "original-pdf",
      coverLetter,
      ...(mode === "as-is" && {
        cvLayout: undefined,
        approved: { [current.profile.originalLanguage]: true },
      }),
    };
  }
  if (
    current.step === SETUP_STEP.approach &&
    updated.step > SETUP_STEP.approach
  ) {
    const applying = store.setupDrafts().applying;
    if (!applying?.mode || applying.coverLetter === undefined)
      throw new Error("Choose how Falcon applies before continuing.");
  }
  if (patch.profile) {
    const master = (settings: Settings) => ({
      masters: settings.profile.masters,
      library: settings.profile.library,
      corrections: settings.profile.corrections,
      preferredLanguage: settings.profile.preferredLanguage,
    });
    if (JSON.stringify(master(current)) !== JSON.stringify(master(updated)))
      updated.profile = { ...updated.profile, updatedAt: now() };
  }
  store.set("settings", updated);
  if (updated.step === ONBOARDING_COMPLETE) {
    store.clearSetupState();
  } else if (patch.step !== undefined && store.setupDrafts().ready) {
    store.saveSetupDraft({ ready: undefined });
  }
}
