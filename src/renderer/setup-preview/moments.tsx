import { ArrowRight } from "lucide-react";
import type { BrowserStatus, Provider } from "../../shared/types";
import { usePreview } from "./PreviewStates";

export function Complete({
  provider,
  browser,
  onReview,
  onFinish,
}: {
  provider?: Provider;
  browser: BrowserStatus | null;
  onReview: () => void;
  onFinish: () => void;
}) {
  const { state } = usePreview();
  const on = state.sources
    .filter((source) => source.on)
    .map((source) => source.name);
  const summary = [
    [
      "AI",
      provider === "codex"
        ? "Codex"
        : provider === "claude"
          ? "Claude Code"
          : "Not selected",
    ],
    ["Browser", browser === "ready" ? "BrowserOS Neo" : "Not connected"],
    ["Search", `${state.occupations.length} occupations · Dortmund and remote`],
    ["Sources", on.length ? on.join(", ") : "None"],
    [
      "Inbox",
      state.gmail === "connected" ? "Gmail, read only" : "Not connected",
    ],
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
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
