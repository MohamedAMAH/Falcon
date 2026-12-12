import { useEffect, useRef, useState, type ComponentType } from "react";
import type { Settings } from "../../shared/types";
import { LiveAnswers, LiveSearch, setupFormId } from "../setup/live-forms";
import { SaveActions, SaveButton, SaveReveal, type ScreenProps } from "../ui";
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
  const { data } = useDash();
  const title =
    data.settings.profile.cvMode === "original-pdf"
      ? "Application documents"
      : "Tailoring";
  return <UserForm form={TailoringForm} title={title} collapseSave />;
}

function TailoringForm({ data, onSave, onDirtyChange }: UserFormProps) {
  const { profile } = data.settings;
  const tailoring = profile.cvMode !== "original-pdf";
  const savedCoverLetter = profile.coverLetter ?? tailoring;
  const [language, setLanguage] = useState(profile.preferredLanguage);
  const [coverLetter, setCoverLetter] = useState(savedCoverLetter);
  const letterChanged = coverLetter !== savedCoverLetter;
  const dirty =
    letterChanged || (tailoring && language !== profile.preferredLanguage);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  return (
    <form
      id={setupFormId}
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({
          profile: {
            ...profile,
            ...(tailoring && { preferredLanguage: language }),
            ...(letterChanged && { coverLetter }),
          },
        });
      }}
    >
      {tailoring && (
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
      )}
      <div className="pv-row">
        <span>
          <strong>Write a cover letter for each job?</strong>
          <small>A one-page letter written for the posting.</small>
        </span>
        <div
          className="db-seg"
          role="group"
          aria-label="Write a cover letter for each job"
        >
          <SegPill />
          <button
            type="button"
            aria-pressed={coverLetter}
            onClick={() => setCoverLetter(true)}
          >
            Yes
          </button>
          <button
            type="button"
            aria-pressed={!coverLetter}
            onClick={() => setCoverLetter(false)}
          >
            No
          </button>
        </div>
      </div>
    </form>
  );
}

export function AnswersScreen() {
  return (
    <div className="db-page">
      <PageHead
        title="Application answers"
        note="Save the answers Falcon uses on employer forms."
      />
      <UserForm form={LiveAnswers} />
    </div>
  );
}
