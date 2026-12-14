import { Gauge } from "lucide-react";
import { FalconSpend, Meter, ProviderUsage, SpendingLimit } from "../metrics";
import { Panel } from "../ui";

export function UsagePreview() {
  return (
    <div className="db-page db-usage-preview">
      <header className="db-head">
        <div>
          <h1>Usage preview</h1>
          <p>Sample data for the Usage card.</p>
        </div>
      </header>

      <div className="db-usage-preview-grid">
        <Panel title="Subscription limits" className="db-usage-card">
          <ProviderUsage name="Codex subscription">
            <ul className="db-meters">
              <Meter
                label="5-hour limit"
                value="34% used"
                used={0.34}
                note="Resets today at 6:20 PM"
              />
              <Meter
                label="Weekly limit"
                value="67% used"
                used={0.67}
                note="Resets Friday at 2:30 PM"
              />
            </ul>
          </ProviderUsage>
          <ProviderUsage name="Claude Code subscription">
            <ul className="db-meters">
              <Meter
                label="5-hour limit"
                value="18% used"
                used={0.18}
                note="Resets today at 7:45 PM"
              />
              <Meter
                label="Weekly limit"
                value="82% used"
                used={0.82}
                note="Resets Monday at 9:00 AM"
              />
            </ul>
          </ProviderUsage>
        </Panel>

        <Panel title="Reported spending" className="db-usage-card">
          <ProviderUsage name="OpenAI API">
            <SpendingLimit used={2} limit={5} />
          </ProviderUsage>
          <ProviderUsage name="Anthropic API">
            <SpendingLimit used={4.6} limit={5} />
          </ProviderUsage>
          <ProviderUsage name="Apify">
            <SpendingLimit used={5} limit={5} cycleNote="Cycle ends January 1" />
          </ProviderUsage>
        </Panel>

        <Panel title="Partial usage" className="db-usage-card">
          <ProviderUsage name="Codex subscription">
            <ul className="db-meters">
              <Meter
                label="Weekly limit"
                value="67% used"
                used={0.67}
                note="Resets Friday at 2:30 PM"
              />
            </ul>
          </ProviderUsage>
          <ProviderUsage name="OpenAI API">
            <FalconSpend amount={0.48} />
          </ProviderUsage>
          <ProviderUsage name="Anthropic API">
            <FalconSpend amount={1.72} partial />
          </ProviderUsage>
          <ProviderUsage name="Jev">
            <FalconSpend amount={0.04} />
          </ProviderUsage>
        </Panel>

        <Panel title="Usage unavailable" className="db-usage-card">
          <ProviderUsage name="Claude Code subscription">
            <p className="db-metric-note">
              <Gauge size={14} aria-hidden="true" />
              Plan limits are currently unavailable.
            </p>
          </ProviderUsage>
          <ProviderUsage name="Anthropic API">
            <p className="db-metric-note">
              <Gauge size={14} aria-hidden="true" />
              Billing access is needed to show account spending.
            </p>
          </ProviderUsage>
          <ProviderUsage name="Apify">
            <p className="db-metric-note">
              <Gauge size={14} aria-hidden="true" />
              Usage is unavailable until Falcon can reach Apify.
            </p>
          </ProviderUsage>
        </Panel>
      </div>
    </div>
  );
}
