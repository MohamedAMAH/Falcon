import {
  matchingCvPageCounts,
  uploadedCvLayout,
} from "../../shared/setup-cv.js";
import type { Command, Settings } from "../../shared/types.js";
import type { Store } from "../storage/store.js";
import type { Engine } from "./engine.js";
import { careerSource } from "../integrations/job-sources/career-boards.js";

type WorkflowCommand = Extract<
  Command,
  {
    type:
      | "retry-source"
      | "search"
      | "source-config"
      | "career-source"
      | "pause"
      | "pause-all"
      | "pause-stage"
      | "stage-off"
      | "search-schedule"
      | "tailoring-mode";
  }
>;

export function runWorkflowCommand(
  command: WorkflowCommand,
  store: Store,
  engine: Engine,
  settingsPatch: (patch: Partial<Settings>) => void,
) {
  switch (command.type) {
    case "retry-source":
      if (typeof command.id !== "string" || !command.id)
        throw new Error("Choose a source to retry.");
      return engine.retrySource(command.id);
    case "search":
      if (engine.stagesOff().search)
        throw new Error("Turn search on to start one.");
      if (store.get("searchPaused", false))
        throw new Error("Resume search to start one.");
      if (!store.settings().sources.some((source) =>
        (command.sourceId ? source.id === command.sourceId : source.enabled) &&
        (!command.deep || !source.paid)))
        throw new Error("Enable at least one source first.");
      void engine
        .search(command.deep === true, command.sourceId)
        .catch(() =>
          store.event("The search failed. See Sources for details.", true),
        );
      return;
    case "career-source": {
      const source = careerSource(command.url);
      if (!source) throw new Error("Enter a public Greenhouse or Lever board URL.");
      const { sources } = store.settings();
      if (sources.some(({ id }) => id === source.id))
        throw new Error("This careers board is already listed in Sources.");
      settingsPatch({ sources: [...sources, source] });
      return;
    }
    case "source-config": {
      const { id, patch } = command;
      const { sources } = store.settings();
      const source = sources.find((item) => item.id === id);
      if (!source) throw new Error("This source could not be found.");
      if (
        patch.budget !== undefined &&
        (!source.paid ||
          !Number.isInteger(patch.budget) ||
          patch.budget < 0 ||
          patch.budget > 500)
      )
        throw new Error("Choose a result limit between 0 and 500.");
      if (patch.enabled !== undefined && typeof patch.enabled !== "boolean")
        throw new Error("Choose whether this source is enabled.");
      if ([patch.chargeLimitCents, patch.dailyChargeLimitCents, patch.monthlyChargeLimitCents].some(
        (limit) => limit != null && (!source.paid || !Number.isSafeInteger(limit) || limit < 0),
      ))
        throw new Error("Enter an Apify spending limit in whole US cents.");
      if (patch.actorId !== undefined && (!source.paid ||
        typeof patch.actorId !== "string" ||
        !/^(?:[\w-]+(?:[~/][\w-]+)?)?$/.test(patch.actorId)))
        throw new Error("Enter an Apify actor ID or an owner and actor name.");
      store.atomic(() =>
        settingsPatch({
          sources: sources.map((item) =>
            item === source
              ? {
                  ...item,
                  budget: patch.budget ?? item.budget,
                  chargeLimitCents: patch.chargeLimitCents ?? item.chargeLimitCents,
                  dailyChargeLimitCents: patch.dailyChargeLimitCents === undefined
                    ? item.dailyChargeLimitCents : patch.dailyChargeLimitCents,
                  monthlyChargeLimitCents: patch.monthlyChargeLimitCents === undefined
                    ? item.monthlyChargeLimitCents : patch.monthlyChargeLimitCents,
                  actorId: patch.actorId === undefined ? item.actorId : patch.actorId.replace("/", "~") || undefined,
                  enabled: patch.enabled ?? item.enabled,
                }
              : item,
          ),
        }),
      );
      return;
    }
    case "pause":
      return engine.pause(command.lane, command.paused);
    case "pause-all":
      return engine.pauseAll(command.paused);
    case "pause-stage":
      return engine.pauseStage(command.stage, command.paused);
    case "stage-off":
      return engine.setStageOff(command.stage, command.off);
    case "search-schedule":
      return engine.setSearchSchedule(command.change);
    case "tailoring-mode": {
      const { profile } = store.settings();
      const layout = uploadedCvLayout(profile);
      if (
        command.enabled &&
        (!layout ||
          !matchingCvPageCounts(layout) ||
          !profile.approved.en ||
          !profile.approved.de)
      )
        throw new Error("Tailoring needs an approved LaTeX CV.");
      if (
        !command.enabled &&
        !store
          .documents()
          .some(({ id, kind }) => kind === "cv" && id === profile.source)
      )
        throw new Error(
          "Upload a PDF CV in Profile before turning tailoring off.",
        );
      store.atomic(() =>
        settingsPatch({
          profile: {
            ...profile,
            cvMode: command.enabled ? "latex" : "original-pdf",
          },
        }),
      );
      engine.tick();
      return;
    }
  }
}
