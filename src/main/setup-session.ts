import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Settings } from "../shared/types.js";
import { modelDefaults } from "./defaults.js";
import {
  ModelFailure,
  subscription,
  type SessionRunner,
} from "./subscription.js";
import type { Store } from "./store.js";

export function setupModel(settings: Settings): Settings {
  return {
    ...settings,
    models: {
      codex: modelDefaults.applyingModels.codex.id,
      claude: modelDefaults.applyingModels.claude.id,
    },
  };
}

export function setupSession(
  store: Store,
  root: string,
  step: "documents" | "tailoring" | "rules",
  source: string,
  images: Buffer[] = [],
  execute: SessionRunner = subscription,
): SessionRunner {
  const directory = (provider: string) =>
    join(
      root,
      "setup-sessions",
      createHash("sha256").update(source).digest("hex"),
      step,
      provider,
    );
  return async (settings, prompt, schema) => {
    const key = `setup-session:${settings.provider}:${step}:${source}`;
    const resume = store.get<string | undefined>(key, undefined);
    const result = await execute(settings, prompt, schema, {
      directory: directory(settings.provider),
      resume,
      images,
    }).catch((error: unknown) => {
      if (!resume || !(error instanceof ModelFailure) || !error.sessionMissing)
        throw error;
      return execute(settings, prompt, schema, {
        directory: directory(settings.provider),
        images,
      });
    });
    if (result.id) store.set(key, result.id);
    return result;
  };
}
