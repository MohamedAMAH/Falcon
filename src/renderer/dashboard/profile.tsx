import { useState, type ReactNode } from "react";
import {
  Check,
  ExternalLink,
  FileText,
  PenLine,
  Plus,
  RefreshCw,
  Upload,
} from "lucide-react";
import { ATTACHMENT_KINDS, kindLabel } from "../../shared/documents";
import { contactLine, entryTextRuns, fullName } from "../../shared/resume";
import type {
  DocumentRecord,
  Entry,
  Language,
  Resume,
} from "../../shared/types";
import { Dropdown } from "../dropdown";
import {
  cleanResume,
  ResumeContactEditor,
  ResumeSectionsEditor,
} from "../settings";
import { date, languageName, SaveActions, SaveButton } from "../ui";
import { cx, useDash } from "./state";
import { Panel, SegPill } from "./ui";
import { TailoringSettings } from "./you";

type AttachmentKind = Exclude<DocumentRecord["kind"], "cv">;

function FileRow({
  file,
  note,
  children,
}: {
  file: DocumentRecord;
  note: string;
  children?: ReactNode;
}) {
  return (
    <div className={cx("pv-file", file.kind === "cv" && "is-main")}>
      <FileText size={16} aria-hidden="true" />
      <span>
        <strong title={file.filename}>{file.filename}</strong>
        <small>{note}</small>
      </span>
      {children}
    </div>
  );
}

function OpenFile({ file }: { file: DocumentRecord }) {
  const { run } = useDash();
  return (
    <button
      type="button"
      className="db-button db-button-small"
      aria-label={`Open ${file.filename}`}
      onClick={() =>
        void run({ type: "open-file", group: "originals", id: file.id })
      }
    >
      <ExternalLink size={13} aria-hidden="true" /> Open
    </button>
  );
}

function Attachments() {
  const { data, run } = useDash();
  const [adding, setAdding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [kind, setKind] = useState<AttachmentKind>("other");
  const files = data.documents.filter((file) => file.kind !== "cv");
  return (
    <Panel
      title="Attachments"
      note="Falcon includes these when an employer asks for them."
      action={
        <button
          type="button"
          className="db-link"
          aria-expanded={adding}
          disabled={uploading}
          onClick={() => setAdding(!adding)}
        >
          {adding ? (
            "Cancel"
          ) : (
            <>
              <Plus size={14} /> Add
            </>
          )}
        </button>
      }
    >
      {files.length ? (
        <ul className="pv-files">
          {files.map((file) => (
            <li key={file.id}>
              <FileRow file={file} note={kindLabel(file.kind)}>
                <OpenFile file={file} />
              </FileRow>
            </li>
          ))}
        </ul>
      ) : (
        !adding && <p className="sp-legend">No attachments yet.</p>
      )}
      {adding && (
        <div className="db-doc-upload">
          <div className="sp-field">
            <span className="sp-field-label">Document type</span>
            <Dropdown
              appearance="setup"
              label="Document type"
              value={kind}
              options={ATTACHMENT_KINDS}
              onChange={setKind}
            />
          </div>
          <button
            type="button"
            className="db-button db-button-small"
            disabled={uploading}
            onClick={async () => {
              setUploading(true);
              try {
                if (await run({ type: "import", kind })) setAdding(false);
              } finally {
                setUploading(false);
              }
            }}
          >
            <Upload size={13} aria-hidden="true" /> Upload PDF
          </button>
        </div>
      )}
    </Panel>
  );
}

function EntryPreview({ entry }: { entry: Entry }) {
  return (
    <div className="pv-cv-entry">
      {(entry.title || entry.rightTitle) && (
        <div className="pv-cv-line">
          <strong>{entry.title}</strong>
          {entry.rightTitle && <span>{entry.rightTitle}</span>}
        </div>
      )}
      {(entry.subtitle || entry.rightSubtitle) && (
        <div className="pv-cv-line">
          <span>{entry.subtitle}</span>
          {entry.rightSubtitle && <span>{entry.rightSubtitle}</span>}
        </div>
      )}
      {entryTextRuns(entry).map(({ paragraph, lines }) => {
        const key = lines[0].index;
        if (paragraph)
          return (
            <div key={key}>
              {lines.map(({ index, text }) => (
                <p key={index}>{text}</p>
              ))}
            </div>
          );
        const List = entry.listStyle === "numbered" ? "ol" : "ul";
        return (
          <List key={key}>
            {lines.map(({ index, text }) => (
              <li key={index}>{text}</li>
            ))}
          </List>
        );
      })}
      {entry.links.length > 0 && (
        <p>{entry.links.map((link) => link.label || link.url).join(" · ")}</p>
      )}
    </div>
  );
}

function EditResumePart({
  children,
  busy,
  onCancel,
  onSave,
}: {
  children: ReactNode;
  busy: boolean;
  onCancel: () => void;
  onSave: () => Promise<void>;
}) {
  return (
    <form
      className="pv-cv-form cv-display stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void onSave();
      }}
    >
      {children}
      <SaveActions>
        <button
          type="button"
          className="db-button db-button-small"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
        <SaveButton
          type="submit"
          className="sp-primary sp-small"
          disabled={busy}
          saving={busy}
        >
          Save
        </SaveButton>
      </SaveActions>
    </form>
  );
}

export function ProfileScreen() {
  const { data, run } = useDash();
  const profile = data.settings.profile;
  const original = profile.originalLanguage;
  const alternate = original === "en" ? "de" : "en";
  const primary = data.documents.find(
    (file) => file.kind === "cv" && file.id === profile.source,
  );
  const otherFiles = data.documents.filter(
    (file) => file.kind === "cv" && file !== primary,
  );
  const [selectedLanguage, setLanguage] = useState<Language | null>(null);
  const language = selectedLanguage ?? original;
  const resume = profile.masters[language];
  const [editing, setEditing] = useState<{
    part: "contact" | number;
    draft: Resume;
  } | null>(null);
  const [working, setWorking] = useState<
    "pick" | "read" | "save" | "translate" | null
  >(null);
  const busy = working !== null;

  async function chooseCv(id?: string) {
    try {
      if (!id) {
        setWorking("pick");
        if (!(await run({ type: "import", kind: "cv" }))) return;
      }
      setWorking("read");
      if (await run({ type: "extract", id })) {
        setLanguage(null);
        setEditing(null);
      }
    } finally {
      setWorking(null);
    }
  }

  async function saveCv(value: Resume, approved: boolean) {
    setWorking("save");
    try {
      if (
        !(await run({
          type: "save-master",
          resume: cleanResume(value),
          approved,
        }))
      )
        return;
      setEditing(null);
      if (
        approved &&
        value.language === original &&
        !profile.masters[alternate]
      ) {
        setLanguage(alternate);
        await translate();
      }
    } finally {
      setWorking(null);
    }
  }

  async function translate() {
    setWorking("translate");
    try {
      await run({ type: "translate" });
    } finally {
      setWorking(null);
    }
  }

  function edit(part: "contact" | number) {
    if (resume) setEditing({ part, draft: resume });
  }

  function updateDraft(draft: Resume) {
    setEditing((current) => current && { ...current, draft });
  }

  const saveEdit = async () => {
    if (editing)
      await saveCv(editing.draft, Boolean(profile.approved[language]));
  };

  return (
    <div className="db-page">
      <header className="db-head">
        <div>
          <h1>Profile</h1>
          <p>Manage your CV, attachments, and tailoring preferences.</p>
        </div>
      </header>
      <div className="pv-profile">
        <div className="db-col">
          <Panel
            title="Your CV"
            note="The original PDF Falcon uses to tailor your CV."
          >
            {primary && (
              <FileRow
                file={primary}
                note={`Imported ${date(primary.imported)}`}
              >
                <span className="pv-chip is-good">
                  <Check size={12} /> In use
                </span>
              </FileRow>
            )}
            <div className="pv-actions">
              {primary && <OpenFile file={primary} />}
              <button
                type="button"
                className="db-button db-button-small"
                disabled={busy || !!editing}
                onClick={() => void chooseCv()}
              >
                <Upload size={13} /> {primary ? "Replace" : "Upload CV"}
              </button>
            </div>
            {working === "read" && (
              <p className="sp-legend pv-cv-status" role="status">
                <RefreshCw size={13} className="sp-spin" /> Reading your CV…
              </p>
            )}
            {otherFiles.length > 0 && (
              <details className="pv-cv-files">
                <summary>Other CV files</summary>
                <ul className="pv-files">
                  {otherFiles.map((file) => (
                    <li key={file.id}>
                      <FileRow
                        file={file}
                        note={`Imported ${date(file.imported)}`}
                      >
                        <button
                          type="button"
                          className="db-button db-button-small"
                          disabled={busy || !!editing}
                          onClick={() => void chooseCv(file.id)}
                        >
                          Use this CV
                        </button>
                        <OpenFile file={file} />
                      </FileRow>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>
          <Attachments />
          <TailoringSettings />
        </div>

        <Panel
          title="CV details"
          note="Edit a section to update the details Falcon uses for tailoring."
          className="pv-cv-panel"
          action={
            <div
              className="db-seg db-seg-quiet"
              role="group"
              aria-label="CV details language"
            >
              <SegPill />
              {(["en", "de"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={language === id}
                  disabled={busy || !!editing}
                  onClick={() => setLanguage(id)}
                >
                  {languageName[id]}
                </button>
              ))}
            </div>
          }
        >
          {resume ? (
            <>
              <article className="pv-paper">
                <header>
                  <h2>{fullName(resume) || `${languageName[language]} CV`}</h2>
                  {resume.headline && <p>{resume.headline}</p>}
                  <small>
                    {[
                      contactLine(resume),
                      ...resume.links.map((link) => link.label || link.url),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {!editing && (
                    <button
                      type="button"
                      className="pv-cv-edit pv-contact-edit"
                      disabled={busy}
                      onClick={() => edit("contact")}
                    >
                      <PenLine size={13} /> Edit contact details
                    </button>
                  )}
                </header>
                {editing?.part === "contact" && (
                  <EditResumePart
                    busy={busy}
                    onCancel={() => setEditing(null)}
                    onSave={saveEdit}
                  >
                    <ResumeContactEditor
                      original={resume}
                      value={editing.draft}
                      change={updateDraft}
                    />
                  </EditResumePart>
                )}
                {resume.sections.map((section, index) => {
                  const activeEdit = editing?.part === index ? editing : null;
                  return (
                    <section
                      key={index}
                      className={cx(
                        "pv-cv-section",
                        activeEdit && "is-editing",
                      )}
                    >
                      <div className="pv-cv-heading">
                        {section.heading && <h3>{section.heading}</h3>}
                        {!editing && (
                          <button
                            type="button"
                            className="pv-cv-edit"
                            disabled={busy}
                            aria-label={`Edit ${section.heading || `CV section ${index + 1}`}`}
                            onClick={() => edit(index)}
                          >
                            <PenLine size={13} /> Edit
                          </button>
                        )}
                      </div>
                      {activeEdit ? (
                        <EditResumePart
                          busy={busy}
                          onCancel={() => setEditing(null)}
                          onSave={saveEdit}
                        >
                          <ResumeSectionsEditor
                            original={[section]}
                            value={[activeEdit.draft.sections[index]]}
                            change={([changed]) =>
                              updateDraft({
                                ...activeEdit.draft,
                                sections: activeEdit.draft.sections.map(
                                  (item, i) => (i === index ? changed : item),
                                ),
                              })
                            }
                          />
                        </EditResumePart>
                      ) : (
                        section.entries.map((entry) => (
                          <EntryPreview key={entry.id} entry={entry} />
                        ))
                      )}
                    </section>
                  );
                })}
              </article>
              {!profile.approved[language] && !editing && (
                <SaveActions>
                  <SaveButton
                    type="button"
                    className="sp-primary sp-small"
                    disabled={busy}
                    saving={working === "save"}
                    onClick={() => void saveCv(resume, true)}
                  >
                    Confirm {languageName[language]} CV
                  </SaveButton>
                </SaveActions>
              )}
            </>
          ) : working === "translate" ? (
            <p className="sp-legend" role="status">
              <RefreshCw size={13} className="sp-spin" /> Translating your CV
              into {languageName[language]}…
            </p>
          ) : !profile.masters[original] ? (
            <p className="sp-legend">Upload a CV to see its details here.</p>
          ) : (
            <div className="pv-cv-empty">
              <p className="sp-legend">
                {profile.approved[original]
                  ? `No ${languageName[language]} translation yet.`
                  : `Confirm your ${languageName[original]} CV before translating it.`}
              </p>
              {profile.approved[original] && (
                <button
                  type="button"
                  className="db-button db-button-small"
                  disabled={busy}
                  onClick={() => void translate()}
                >
                  Translate to {languageName[language]}
                </button>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
