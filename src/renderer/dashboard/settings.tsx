import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { Settings } from "../../shared/types";
import {
  BrowserSetup,
  Connections,
  JevSettings,
  ProfileSettings,
  ProviderSettings,
} from "../settings";
import { LiveAnswers, LiveSearch, setupFormId } from "../setup/live-forms";
import { isActive, laneLabels } from "./live";
import { useDash, type SettingsTab } from "./state";

const tabs: { id: SettingsTab; label: string }[] = [
  { id: "search", label: "Search" },
  { id: "answers", label: "Application answers" },
  { id: "documents", label: "CV and documents" },
  { id: "connections", label: "Connections" },
  { id: "background", label: "Background work" },
];

export function SettingsScreen() {
  const { data, run, settingsTab } = useDash();
  const [tab, setTab] = useState(settingsTab);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  async function onSave(patch: Partial<Settings>) {
    if (saving) return;
    setSaving(true);
    window.clearTimeout(timeout.current);
    try {
      if (await run({ type: "settings", patch })) {
        setSaved(true);
        timeout.current = window.setTimeout(() => setSaved(false), 1600);
      }
    } finally {
      setSaving(false);
    }
  }
  const form = tab === "search" || tab === "answers";
  const props = { data, run };
  return (
    <div className="db-page">
      <header className="db-head">
        <div>
          <h1>Settings</h1>
          <p>Manage your search, documents and background work.</p>
        </div>
        {form && (
          <button
            type="submit"
            form={setupFormId}
            className="db-primary"
            disabled={saving}
          >
            <Check size={15} />{" "}
            {saving ? "Saving…" : saved ? "Saved" : "Save changes"}
          </button>
        )}
      </header>
      <div className="db-settings">
        <nav className="db-subnav" aria-label="Settings">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => {
                setSaved(false);
                setTab(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="db-panel db-settings-body">
          {tab === "search" && <LiveSearch {...props} onSave={onSave} />}
          {tab === "answers" && <LiveAnswers {...props} onSave={onSave} />}
          {tab === "documents" && <ProfileSettings {...props} />}
          {tab === "connections" && (
            <div className="stack">
              <ProviderSettings {...props} />
              <BrowserSetup {...props} />
              <Connections {...props} />
              <JevSettings {...props} />
            </div>
          )}
          {tab === "background" && (
            <ul className="db-rows">
              {(Object.keys(laneLabels) as (keyof typeof laneLabels)[]).map(
                (lane) => {
                  const tasks = data.queues.filter(
                    (task) => task.lane === lane && isActive(task),
                  );
                  const running = tasks.filter(
                    (task) => task.state === "running",
                  ).length;
                  const paused = data.paused[lane];
                  return (
                    <li key={lane} className="db-row">
                      <span className="db-row-text">
                        <strong>{laneLabels[lane]}</strong>
                        <small>
                          {running} running · {tasks.length - running} waiting
                        </small>
                      </span>
                      <button
                        type="button"
                        className="db-button db-button-small"
                        onClick={() =>
                          void run({ type: "pause", lane, paused: !paused })
                        }
                      >
                        {paused ? "Resume" : "Pause"}
                      </button>
                    </li>
                  );
                },
              )}
              {data.launchAtLogin !== undefined && (
                <li className="db-row">
                  <span className="db-row-text">
                    <strong>Start with Windows</strong>
                    <small>Open Falcon when you sign in.</small>
                  </span>
                  <button
                    type="button"
                    className="db-button db-button-small"
                    role="switch"
                    aria-label="Start with Windows"
                    aria-checked={data.launchAtLogin}
                    onClick={() =>
                      void run({
                        type: "launch-at-login",
                        enabled: !data.launchAtLogin,
                      })
                    }
                  >
                    {data.launchAtLogin ? "On" : "Off"}
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
