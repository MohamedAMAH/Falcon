import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { Check, FileText, RefreshCw, Upload } from "lucide-react";
import { DOCUMENT_KINDS, kindLabel } from "../../shared/documents";
import type { DocumentRecord, Settings } from "../../shared/types";
import { Dropdown } from "../dropdown";
import { MasterEditor } from "../settings";
import { LiveAnswers, LiveSearch, setupFormId } from "../setup/live-forms";
import { CvLanguage, Section, Stepper, Switch } from "../setup/steps";
import {
  date,
  languageName,
  SaveActions,
  SaveButton,
  SaveReveal,
  type ScreenProps,
} from "../ui";
import { isActive, laneLabels } from "./live";
import { useDash } from "./state";
import { Panel } from "./ui";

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
}: {
  form: ComponentType<UserFormProps>;
  title?: string;
}) {
  const { data, run } = useDash();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  return (
    <Panel title={title} className="db-you-content">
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
      <SaveReveal show={dirty || saving || saved}>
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
      className="sp-stack"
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
      <CvLanguage value={language} onChange={setLanguage} />
      <div className="sp-row">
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

/* CV and documents */
export function ProfileScreen() {
  const { data, run } = useDash();
  const profile = data.settings.profile;
  const [kind, setKind] = useState<DocumentRecord["kind"]>("cv");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const original = profile.originalLanguage;
  const second = original === "en" ? "de" : "en";
  const resumes = [profile.masters[original], profile.masters[second]].filter(
    (resume) => resume !== undefined,
  );
  return (
    <div className="db-page">
      <PageHead
        title="Profile"
        note="Manage your CV, supporting documents and tailoring preferences."
      />
      <div className="db-you-grid">
        <div className="db-col">
          <Panel
            title="Original files"
            note="Falcon attaches these when an employer asks for that kind of document."
          >
            {data.documents.length > 0 && (
              <ul className="sp-list">
                {data.documents.map((item) => (
                  <li key={item.id}>
                    <span className="db-doc-name">
                      <FileText size={16} aria-hidden="true" />
                      <span>
                        <strong>{item.filename}</strong>
                        <small>
                          {kindLabel(item.kind)} · {date(item.imported)}
                          {item.id === profile.source &&
                            " · Falcon uses this CV"}
                        </small>
                      </span>
                    </span>
                    <div className="sp-language-actions">
                      {item.kind === "cv" && item.id !== profile.source && (
                        <button
                          type="button"
                          className="sp-ghost sp-compact-action"
                          disabled={!!busy}
                          onClick={async () => {
                            setBusy("analyze");
                            await run({ type: "extract", id: item.id });
                            setBusy("");
                          }}
                        >
                          Use this CV
                        </button>
                      )}
                      <button
                        type="button"
                        className="sp-ghost sp-compact-action"
                        onClick={() =>
                          void run({
                            type: "open-file",
                            group: "originals",
                            id: item.id,
                          })
                        }
                      >
                        Open
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="db-doc-upload">
              <div className="sp-field">
                <span className="sp-field-label">Add a file</span>
                <Dropdown
                  appearance="setup"
                  label="Document type"
                  value={kind}
                  options={[...DOCUMENT_KINDS]}
                  onChange={setKind}
                />
              </div>
              <button
                type="button"
                className="sp-primary sp-small"
                disabled={!!busy}
                onClick={async () => {
                  setBusy("upload");
                  const added = await run({ type: "import", kind });
                  if (added && kind === "cv") {
                    setBusy("analyze");
                    await run({ type: "extract" });
                  }
                  setBusy("");
                }}
              >
                <Upload size={15} aria-hidden="true" /> Upload PDF
              </button>
            </div>
            {busy === "analyze" && <Working>Reading your CV…</Working>}
          </Panel>
          <UserForm form={TailoringForm} title="Tailoring" />
        </div>
        <Panel
          title="CV details"
          note="Falcon uses these details when tailoring your CV."
        >
          {!resumes.length ? (
            <p className="sp-legend">
              Upload your CV as a PDF. Falcon reads it right away.
            </p>
          ) : (
            resumes.map((resume) => (
              <div key={resume.language + JSON.stringify(resume)}>
                <MasterEditor
                  value={resume}
                  approved={Boolean(profile.approved[resume.language])}
                  reviewTitle={`${languageName[resume.language]} CV${
                    profile.approved[resume.language] ? " · confirmed" : ""
                  }`}
                  disabled={!!busy}
                  onSave={async (value, approved) => {
                    setMessage("");
                    if (
                      await run({
                        type: "save-master",
                        resume: value,
                        approved,
                      })
                    ) {
                      setMessage(
                        `${languageName[value.language]} CV details saved.`,
                      );
                      if (approved && value.language === original) {
                        setBusy("translate");
                        await run({ type: "translate" });
                        setBusy("");
                      }
                    }
                  }}
                />
              </div>
            ))
          )}
          {profile.approved[original] &&
            !profile.masters[second] &&
            busy !== "translate" && (
              <div className="sp-actions sp-actions-start">
                <button
                  type="button"
                  className="sp-ghost sp-compact-action"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy("translate");
                    await run({ type: "translate" });
                    setBusy("");
                  }}
                >
                  Translate to {languageName[second]}
                </button>
              </div>
            )}
          {busy === "translate" && (
            <Working>Translating your CV into {languageName[second]}…</Working>
          )}
          {message && busy !== "translate" && (
            <p className="sp-legend" role="status">
              <Check size={13} /> {message}
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Working({ children }: { children: ReactNode }) {
  return (
    <p className="sp-legend" role="status">
      <RefreshCw size={13} className="sp-spin" aria-hidden="true" /> {children}
    </p>
  );
}
