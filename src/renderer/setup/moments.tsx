import { ChevronRight } from "lucide-react";
import type { BrowserStatus, Settings } from "../../shared/types";
import { fieldFor } from "../../shared/occupations";
export function Complete({
  browser,
  settings,
  gmailConnected,
  onReview,
  onFinish,
}: {
  browser: BrowserStatus | null;
  settings: Settings;
  gmailConnected: boolean;
  onReview: () => void;
  onFinish: () => void;
}) {
  const on = settings.sources
    .filter((source) => source.enabled)
    .map((source) => source.label);
  const occupations = settings.preferences.occupations;
  const summary = [
    ["AI", settings.provider === "codex" ? "Codex" : "Claude Code"],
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
