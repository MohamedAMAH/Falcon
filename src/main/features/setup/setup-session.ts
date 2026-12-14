import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  ModelFailure,
  subscription,
  type SessionRunner,
} from "../../integrations/models/subscription.js";
import type { Store } from "../../storage/store.js";

export function setupSession(
  store: Store,
  root: string,
  source: string,
  images: Buffer[] = [],
  execute: SessionRunner = subscription,
): SessionRunner {
  const directory = (provider: string) =>
    join(
      root,
      "setup-sessions",
      createHash("sha256").update(source).digest("hex"),
      "documents",
      provider,
    );
  return async (settings, prompt, schema) => {
    const key = `setup-session:${settings.provider}:documents:${source}`;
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
