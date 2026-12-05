import { useEffect, useRef, useState, type ComponentType } from "react";
import type { Settings } from "../../shared/types";
import { LiveAnswers, LiveSearch, setupFormId } from "../setup/live-forms";
import { Section, Stepper, Switch } from "../setup/steps";
import { SaveActions, SaveButton, SaveReveal, type ScreenProps } from "../ui";
import { isActive, laneLabels } from "./live";
import { cx, useDash } from "./state";
import { Panel, SegPill } from "./ui";

function PageHead({ title, note }: { title: string; note: string }) {
  return (
    <header className="db-head">
      <div>
        <h1>{title}</h1>
        <p>{note}</p>
      </div>
    </header>
  );
}

type UserFormProps = ScreenProps & {
  onSave: (patch: Partial<Settings>) => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
};

function UserForm({
  form: Form,
  title,
  className,
  collapseSave = false,
}: {
  form: ComponentType<UserFormProps>;
  title?: string;
  className?: string;
  collapseSave?: boolean;
}) {
  const { data, run } = useDash();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  return (
    <Panel title={title} className={cx("db-you-content", className)}>
      <Form
        data={data}
        run={run}
        onDirtyChange={setDirty}
        onSave={async (patch) => {
          if (saving || !dirty) return;
          setSaving(true);
          setSaved(false);
          window.clearTimeout(timeout.current);
          try {
            if (await run({ type: "settings", patch })) {
              setSaved(true);
              timeout.current = window.setTimeout(() => setSaved(false), 1100);
            }
          } finally {
            setSaving(false);
          }
        }}
      />
      <SaveReveal show={dirty || saving || saved} collapse={collapseSave}>
        <SaveActions>
          <SaveButton
            type="submit"
            form={setupFormId}
            className="sp-primary sp-small"
            disabled={saving || !dirty}
            saving={saving}
          >
            {saving ? "Saving…" : saved && !dirty ? "Saved" : "Save changes"}
          </SaveButton>
        </SaveActions>
      </SaveReveal>
    </Panel>
  );
}

export function SearchScreen() {
  return (
    <div className="db-page">
      <PageHead
        title="Search"
        note="Choose the fields, job types and places Falcon searches, and how long it waits between searches."
      />
      <UserForm form={LiveSearch} />
    </div>
  );
}

export function TailoringSettings() {
  return <UserForm form={TailoringForm} title="Tailoring" collapseSave />;
}

function TailoringForm({ data, onSave, onDirtyChange }: UserFormProps) {
  const { profile } = data.settings;
  const [language, setLanguage] = useState(profile.preferredLanguage);
  const [pages, setPages] = useState(profile.pageLimit);
  const dirty =
    language !== profile.preferredLanguage || pages !== profile.pageLimit;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  return (
    <form
      id={setupFormId}
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({
          profile: {
            ...profile,
            preferredLanguage: language,
            pageLimit: pages,
          },
        });
      }}
    >
      <div className="pv-row">
        <span>
          <strong>CV language</strong>
          <small>Language used for tailored documents</small>
        </span>
        <div className="db-seg" role="group" aria-label="CV language">
          <SegPill />
          {(
            [
              ["posting", "Posting"],
              ["en", "English"],
              ["de", "German"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={language === id}
              onClick={() => setLanguage(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="pv-row">
        <span>
          <strong>CV page limit</strong>
          <small>Falcon tries to fit each tailored CV within this limit.</small>
        </span>
        <Stepper
          label="CV page limit"
          value={pages}
          onChange={setPages}
          min={1}
          max={10}
          unit={pages === 1 ? "page" : "pages"}
        />
      </div>
    </form>
  );
}

export function WorkflowScreen() {
  return (
    <div className="db-page">
      <PageHead
        title="Workflow"
        note="Manage the answers Falcon uses when applying and the queues it runs in the background."
      />
      <div className="db-you-grid db-workflow-grid">
        <UserForm form={LiveAnswers} title="Application answers" />
        <BackgroundWork />
      </div>
    </div>
  );
}

function BackgroundWork() {
  const { data, run } = useDash();
  return (
    <Panel className="db-you-content sp-stack">
      <Section title="Background work">
        <ul className="sp-list">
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
                <li key={lane}>
                  <span>
                    <strong>{laneLabels[lane]}</strong>
                    <small>
                      {paused
                        ? "Paused"
                        : `${running} running · ${tasks.length - running} waiting`}
                    </small>
                  </span>
                  <Switch
                    on={!paused}
                    label={laneLabels[lane]}
                    onChange={(on) =>
                      void run({ type: "pause", lane, paused: !on })
                    }
                  />
                </li>
              );
            },
          )}
        </ul>
      </Section>
      {data.launchAtLogin !== undefined && (
        <Section title="Startup">
          <ul className="sp-list">
            <li>
              <span>
                <strong>Start with Windows</strong>
                <small>Open Falcon in the tray when you sign in.</small>
              </span>
              <Switch
                on={data.launchAtLogin}
                label="Start with Windows"
                onChange={(enabled) =>
                  void run({ type: "launch-at-login", enabled })
                }
              />
            </li>
          </ul>
        </Section>
      )}
    </Panel>
  );
}
