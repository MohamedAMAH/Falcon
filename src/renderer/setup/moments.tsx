import { ChevronRight } from "lucide-react";
import type { BrowserStatus, Settings } from "../../shared/types";
import { fieldFor } from "../../shared/occupations";
import {
  apiModelIdentity,
  apiModelInfo,
  apiTasks,
  modelRoute,
  readSubscriptionTarget,
  subscriptionLabels,
  taskModelKey,
  type ApiModelCatalog,
  type ModelTarget,
} from "../../shared/model-api";
export function Complete({
  browser,
  settings,
  gmailConnected,
  catalog,
  onReview,
  onFinish,
}: {
  browser: BrowserStatus | null;
  settings: Settings;
  gmailConnected: boolean;
  catalog?: ApiModelCatalog;
  onReview: () => void;
  onFinish: () => void;
}) {
  const on = settings.sources
    .filter((source) => source.enabled)
    .map((source) => source.label);
  const occupations = settings.preferences.occupations;
  const tailored = settings.profile.cvMode === "latex";
  const runs = (target: ModelTarget, task: keyof typeof taskModelKey) => {
    const subscription = readSubscriptionTarget(target, settings.provider);
    if (subscription) {
      const { provider, model } = subscription;
      return `${subscriptionLabels[provider]} (${model ?? settings[taskModelKey[task]][provider]})`;
    }
    return apiModelInfo(target, catalog)?.label ?? apiModelIdentity(target)?.id ?? target;
  };
  const routes = apiTasks
    .filter(({ task }) => task !== "cv" && (tailored || task !== "tailoring"))
    .map(({ task, label }) => {
      const route = modelRoute(settings.modelApi, task);
      return [
        label,
        route.fallback
          ? `${runs(route.primary, task)}, then ${runs(route.fallback, task)}`
          : runs(route.primary, task),
      ];
    });
  const jev = settings.jev ?? { sorting: false, inbox: false };
  const summary = [
    [
      "Approach",
      `${tailored ? "Tailored for each job" : "Your CV as it is"}${
        settings.profile.coverLetter ? ", with cover letters" : ""
      }`,
    ],
    ...routes,
    [
      "Jev",
      jev.sorting && jev.inbox
        ? "Sorting and inbox matching"
        : jev.sorting
          ? "Sorting"
          : jev.inbox
            ? "Inbox matching"
            : "Off",
    ],
    ["Browser", browser === "ready" ? "BrowserOS Neo" : "Not connected"],
    [
      "Search",
      occupations.map((value) => fieldFor(value)?.label ?? value).join(", ") ||
        "No fields selected",
    ],
    ["Sources", on.length ? on.join(", ") : "None"],
    ["Inbox", gmailConnected ? "Gmail, read only" : "Not connected"],
  ];
  return (
    <div className="sp-moment sp-complete">
      <svg className="sp-done-mark" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="29" pathLength="100" />
        <path d="M20 33.5l8 8 16-18" pathLength="100" />
      </svg>
      <h1 id="sp-title" tabIndex={-1}>
        Setup complete
      </h1>
      <p>Falcon is ready to look for jobs.</p>
      <dl className="sp-summary">
        {summary.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="sp-moment-actions">
        <button className="sp-back" onClick={onReview}>
          Review setup
        </button>
        <button className="sp-primary sp-large" onClick={onFinish}>
          Go to dashboard
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
