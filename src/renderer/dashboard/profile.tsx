import { useState, type ReactNode } from "react";
import {
  Check,
  ExternalLink,
  FileText,
  Plus,
  RefreshCw,
  Upload,
} from "lucide-react";
import { ATTACHMENT_KINDS, kindLabel } from "../../shared/documents";
import type { DocumentRecord, Language, Resume } from "../../shared/types";
import { Dropdown } from "../dropdown";
import { date, languageName, SaveActions, SaveButton } from "../ui";
import { CvPreview } from "./cv-preview";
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

export function ProfileScreen() {
  const { data, run } = useDash();
  const profile = data.settings.profile;
  const tailoring = profile.cvMode !== "original-pdf";
  const original = profile.originalLanguage;
  const alternate = original === "en" ? "de" : "en";
  const primary = data.documents.find(
    (file) => file.kind === "cv" && file.id === profile.source,
  );
  const otherFiles = data.documents.filter(
    (file) =>
      file.kind === "cv" && file !== primary && file.cvInput !== "translation",
  );
  const [selectedLanguage, setLanguage] = useState<Language | null>(null);
  const language = tailoring ? (selectedLanguage ?? original) : original;
  const resume = profile.masters[language];
  const [working, setWorking] = useState<
    "pick" | "read" | "confirm" | "translate" | null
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
      }
    } finally {
      setWorking(null);
    }
  }

  async function confirmCv(value: Resume) {
    setWorking("confirm");
    try {
      if (!(await run({ type: "save-master", resume: value, approved: true })))
        return;
      if (
        tailoring &&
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

  return (
    <div className="db-page profile-page">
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
            note={
              tailoring
                ? "The original PDF Falcon uses to tailor your CV."
                : "The PDF Falcon sends with each application."
            }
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
                disabled={busy}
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
                          disabled={busy}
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
            {resume && !profile.approved[language] && (
              <SaveActions>
                <SaveButton
                  type="button"
                  className="sp-primary sp-small"
                  disabled={busy}
                  saving={working === "confirm"}
                  onClick={() => void confirmCv(resume)}
                >
                  Confirm {languageName[language]} CV
                </SaveButton>
              </SaveActions>
            )}
            {tailoring &&
              language !== original &&
              !resume &&
              profile.approved[original] && (
                <div className="pv-actions">
                  <button
                    type="button"
                    className="db-button db-button-small"
                    disabled={busy}
                    onClick={() => void translate()}
                  >
                    Translate to {languageName[language]}
                  </button>
                </div>
              )}
          </Panel>
          <Attachments />
          {tailoring && <TailoringSettings />}
        </div>

        <Panel
          title="CV details"
          note={
            resume
              ? tailoring
                ? "Details Falcon uses for tailoring"
                : "Details Falcon uses for matching and applications"
              : undefined
          }
          className="pv-cv-panel"
          action={
            tailoring ? (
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
                    disabled={busy}
                    onClick={() => setLanguage(id)}
                  >
                    {languageName[id]}
                  </button>
                ))}
              </div>
            ) : undefined
          }
        >
          {/* The CV preview is read-only. The shared editor remains available during setup. */}
          {resume ? (
            <CvPreview key={language} resume={resume} />
          ) : working === "translate" ? (
            <p className="sp-legend" role="status">
              <RefreshCw size={13} className="sp-spin" /> Translating your CV
              into {languageName[language]}…
            </p>
          ) : (
            <p className="sp-legend">
              {!primary && !profile.masters[original]
                ? "Upload a CV to see its details here."
                : profile.approved[original]
                  ? "No " + languageName[language] + " translation yet."
                  : "Confirm your " +
                    languageName[original] +
                    " CV before translating it."}
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
