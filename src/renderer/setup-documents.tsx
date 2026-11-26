import { useState, type DragEvent } from "react";
import { FileText, RefreshCw, Upload } from "lucide-react";
import type { Language, Snapshot } from "../shared/types";
import {
  ATTACHMENT_KINDS,
  kindLabel,
  type DocumentKind,
} from "../shared/documents";
import { Dropdown } from "./dropdown";
import { MasterEditor } from "./settings";
import { languageName, type Run } from "./ui";

const ANALYZING = "Analyzing your CV";

export function SetupDocuments({
  data,
  run,
  dropCv,
  busy,
  setBusy,
}: {
  data: Pick<Snapshot, "settings" | "documents">;
  run: Run;
  dropCv?: (file: File) => Promise<boolean>;
  busy: string;
  setBusy: (value: string) => void;
}) {
  const { profile } = data.settings;
  const [cvId, selectCv] = useState<string>();
  const [readFailed, setReadFailed] = useState(false);
  const [edit, setEdit] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState("");
  const [attachmentKind, setAttachmentKind] =
    useState<DocumentKind>("recommendation");
  const cvs = data.documents.filter((item) => item.kind === "cv");
  const cv = cvs.find((item) => item.id === cvId) ?? cvs[0];
  const attachments = data.documents.filter((item) => item.kind !== "cv");
  const original = profile.originalLanguage;
  const second: Language = original === "en" ? "de" : "en";
  const details = cv ? profile.masters[original] : undefined;
  const approved = Boolean(profile.approved[original]);
  const canTranslate = approved && Boolean(details);
  const versions = [details, details ? profile.masters[second] : undefined];

  async function perform(label: string, action: () => Promise<boolean>) {
    if (busy) return false;
    setBusy(label);
    setDropError("");
    try {
      return await action();
    } finally {
      setBusy("");
    }
  }

  /* Reads the CV into its fields as soon as it is uploaded. Without an id the
     main process reads the newest CV, and skips one it has already read. */
  async function analyze(id?: string) {
    setReadFailed(false);
    const read = await perform(ANALYZING, () =>
      run({ type: "extract", ...(id ? { id } : {}) }),
    );
    setReadFailed(!read);
    if (read) setEdit(true);
  }

  async function chooseCv() {
    const picked = await perform("Choosing a CV", () =>
      run({ type: "import", kind: "cv" }),
    );
    if (!picked) return;
    selectCv(undefined);
    await analyze();
  }

  async function onDrop(event: DragEvent) {
    if (!dropCv) return;
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    if (event.dataTransfer.files.length !== 1) {
      setDropError("Drop one CV PDF at a time.");
      return;
    }
    const added = await perform("Importing your CV", () =>
      dropCv(event.dataTransfer.files[0]),
    );
    if (!added) return;
    selectCv(undefined);
    await analyze();
  }

  function openOriginal(id: string) {
    void run({ type: "open-file", group: "originals", id });
  }

  function prepareTranslation() {
    void perform(
      `Translating CV details into ${languageName[second]}`,
      async () => {
        const prepared = await run({ type: "translate" });
        if (prepared) setEdit(true);
        return prepared;
      },
    );
  }

  return (
    <div className="sp-stack sp-documents">
      <div
        className="sp-stack"
        onDragOver={(event) => {
          if (!dropCv || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = busy ? "none" : "copy";
          setDragging(!busy);
        }}
        onDragLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          )
            setDragging(false);
        }}
        onDrop={(event) => void onDrop(event)}
      >
        {cv ? (
          <div
            className="sp-file sp-cv-file"
            data-dragging={dragging || undefined}
          >
            <FileText size={20} aria-hidden="true" />
            <div className="sp-cv-name">
              {cvs.length > 1 ? (
                <Dropdown
                  appearance="setup"
                  label="Imported CV"
                  value={cv.id}
                  options={cvs.map(({ id, filename }) => ({
                    value: id,
                    label: filename,
                  }))}
                  onChange={(id) => {
                    selectCv(id);
                    if (id !== profile.source) void analyze(id);
                  }}
                />
              ) : (
                <strong>{cv.filename}</strong>
              )}
              <small>Original CV</small>
            </div>
            <button
              type="button"
              className="sp-quiet"
              onClick={() => openOriginal(cv.id)}
            >
              Open original
            </button>
            <button
              type="button"
              className="sp-quiet"
              disabled={!!busy}
              onClick={() => void chooseCv()}
            >
              Choose another CV
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="sp-drop"
            data-dragging={dragging || undefined}
            disabled={!!busy}
            onClick={() => void chooseCv()}
          >
            <Upload size={22} aria-hidden="true" />
            <strong>Upload your CV</strong>
            <small>
              {dropCv
                ? "Choose or drop a PDF with selectable text."
                : "Choose a PDF with selectable text."}
            </small>
          </button>
        )}
        {dropError && (
          <p className="sp-warn" role="alert">
            {dropError}
          </p>
        )}
        {busy === ANALYZING && (
          <div className="sp-analyzing" role="status">
            <div className="sp-analyzing-head">
              <RefreshCw size={17} className="sp-spin" aria-hidden="true" />
              <span>
                <strong>Analyzing your CV</strong>
                <small>
                  Falcon is reading your contact details, experience, projects
                  and links. This can take a minute.
                </small>
              </span>
            </div>
            <ul aria-hidden="true">
              {[72, 54, 88, 46, 64].map((width, index) => (
                <li key={index}>
                  <i className="sp-skeleton" style={{ width: `${width}%` }} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {cv && readFailed && !busy && (
          <div className="sp-notice is-error">
            <span>
              <strong>Falcon couldn’t analyze this CV</strong>
              <small>
                Check the message above, then try again or choose another PDF.
              </small>
            </span>
            <button
              type="button"
              className="sp-quiet"
              onClick={() => void analyze(cv.id)}
            >
              <RefreshCw size={14} aria-hidden="true" /> Try again
            </button>
          </div>
        )}
      </div>

      {details && busy !== ANALYZING && (
        <div className={`sp-master${approved ? " is-approved" : ""}`}>
          <div className="sp-master-head">
            <span>
              <strong>{languageName[original]} CV details</strong>
              <small>
                {approved
                  ? "Confirmed for applications."
                  : "Check what Falcon read from your PDF."}
              </small>
            </span>
            <button
              type="button"
              className="sp-quiet"
              aria-expanded={edit}
              disabled={!!busy}
              onClick={() => setEdit(!edit)}
            >
              {edit ? "Close review" : "Review CV details"}
            </button>
          </div>
          {!edit && (
            <ul>
              {details.sections.map((section, index) => (
                <li key={index}>
                  <span>{section.heading}</span>
                  <small>
                    {section.entries.length}{" "}
                    {section.entries.length === 1 ? "entry" : "entries"}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {canTranslate && (
        <div className="sp-row">
          <span>
            <strong>{languageName[second]} version</strong>
            <small>
              {profile.approved[second]
                ? "Confirmed for applications."
                : profile.masters[second]
                  ? "Review and confirm the translation before Falcon uses it."
                  : "For postings written in the other language."}
            </small>
          </span>
          {profile.masters[second] ? (
            <div className="sp-actions">
              <button
                type="button"
                className="sp-quiet"
                disabled={!!busy}
                onClick={() => setEdit(true)}
              >{`Review ${languageName[second]} CV details`}</button>
              <button
                type="button"
                className="sp-quiet"
                disabled={!!busy}
                onClick={prepareTranslation}
              >
                Prepare again
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="sp-quiet"
              disabled={!!busy}
              onClick={prepareTranslation}
            >{`Translate to ${languageName[second]}`}</button>
          )}
        </div>
      )}

      {edit && details && (
        <div className="sp-document-editor">
          {versions.map(
            (resume) =>
              resume && (
                <MasterEditor
                  key={resume.language + JSON.stringify(resume)}
                  value={resume}
                  approved={!!profile.approved[resume.language]}
                  appearance="setup"
                  disabled={!!busy}
                  onSave={async (resume, nextApproved) => {
                    await perform("Saving your CV details", () =>
                      run({
                        type: "save-master",
                        resume,
                        approved: nextApproved,
                      }),
                    );
                  }}
                />
              ),
          )}
        </div>
      )}

      <section
        className="sp-stack sp-attachments"
        aria-label="Optional attachments"
      >
        <h2>Optional attachments</h2>
        <div className="sp-field">
          <span className="sp-field-label">Document type</span>
          <div className="sp-upload-row">
            <Dropdown
              appearance="setup"
              label="Document type"
              value={attachmentKind}
              options={[...ATTACHMENT_KINDS]}
              onChange={setAttachmentKind}
            />
            <button
              type="button"
              className="sp-primary sp-small"
              disabled={!!busy}
              onClick={() =>
                void perform("Uploading documents", () =>
                  run({ type: "import", kind: attachmentKind }),
                )
              }
            >
              <Upload size={15} aria-hidden="true" /> Upload PDF
            </button>
          </div>
          <small>
            Falcon attaches these when an employer asks for that kind of
            document.
          </small>
        </div>
        {attachments.map((item) => (
          <div className="sp-file sp-file-soft" key={item.id}>
            <FileText size={18} aria-hidden="true" />
            <span>
              <strong>{item.filename}</strong>
              <small>{kindLabel(item.kind)}</small>
            </span>
            <button
              type="button"
              className="sp-quiet"
              onClick={() => openOriginal(item.id)}
            >
              Open PDF
            </button>
          </div>
        ))}
      </section>
      {busy && busy !== ANALYZING && (
        <p className="sp-busy" role="status">
          <RefreshCw size={15} className="sp-spin" aria-hidden="true" />
          {busy}…
        </p>
      )}
    </div>
  );
}
