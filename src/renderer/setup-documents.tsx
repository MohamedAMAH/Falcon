import { useState, type DragEvent } from "react";
import { FileText, LoaderCircle, RefreshCw, Upload } from "lucide-react";
import type { Language, Snapshot } from "../shared/types";
import { ATTACHMENT_KINDS, type DocumentKind } from "../shared/documents";
import { Dropdown } from "./dropdown";
import { MasterEditor } from "./settings";
import { languageName, type Run } from "./ui";

const ANALYZING = "Analyzing your CV";
const UPLOADING_ATTACHMENT = "Uploading document";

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
  const [translateFailed, setTranslateFailed] = useState(false);
  const [review, setReview] = useState<"original" | "translation">();
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState("");
  const [attachmentKind, setAttachmentKind] = useState<DocumentKind>(
    () =>
      data.documents.find((item) => item.kind !== "cv")?.kind ??
      "recommendation",
  );
  const cvs = data.documents.filter((item) => item.kind === "cv");
  const cv = cvs.find((item) => item.id === cvId) ?? cvs[0];
  const attachment = data.documents.find(
    (item) => item.kind === attachmentKind,
  );
  const uploadingAttachment = busy === UPLOADING_ATTACHMENT;
  const original = profile.originalLanguage;
  const second: Language = original === "en" ? "de" : "en";
  const details = cv ? profile.masters[original] : undefined;
  const approved = Boolean(profile.approved[original]);
  const canTranslate = approved && Boolean(details);
  const translation = profile.masters[second];
  const reviewed = review === "translation" ? translation : details;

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
    if (read) setReview("original");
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

  /* Runs right after the original details are confirmed. */
  async function translate() {
    setTranslateFailed(false);
    const prepared = await perform(
      `Translating your CV into ${languageName[second]}`,
      () => run({ type: "translate" }),
    );
    setTranslateFailed(!prepared);
    if (prepared) setReview("translation");
  }

  async function openReview(version: "original" | "translation") {
    if (
      details?.sections.some((section) =>
        section.entries.some((entry) => entry.paragraphIndexes === undefined),
      )
    )
      await perform("Checking your CV format", () =>
        run({ type: "refresh-cv-format" }),
      );
    setReview(version);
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

      {details && !review && busy !== ANALYZING && (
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
              disabled={!!busy}
              onClick={() => void openReview("original")}
            >
              Review CV details
            </button>
          </div>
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
        </div>
      )}

      {canTranslate && !review && (
        <div className="sp-row">
          <span>
            <strong>{languageName[second]} version</strong>
            <small>
              {profile.approved[second]
                ? "Confirmed for applications."
                : profile.masters[second]
                  ? "Review and confirm the translation before Falcon uses it."
                  : translateFailed
                    ? "Falcon couldn’t translate your CV. Try again."
                    : `Falcon translates your CV into ${languageName[second]} for postings in that language.`}
            </small>
          </span>
          {translateFailed && (
            <button
              type="button"
              className="sp-quiet"
              disabled={!!busy}
              onClick={() => void translate()}
            >
              <RefreshCw size={14} aria-hidden="true" /> Try again
            </button>
          )}
          {translation && !translateFailed && (
            <button
              type="button"
              className="sp-quiet"
              disabled={!!busy}
              onClick={() => void openReview("translation")}
            >{`Review ${languageName[second]} CV details`}</button>
          )}
        </div>
      )}

      {review && reviewed && busy !== ANALYZING && (
        <div className="sp-document-editor">
          <MasterEditor
            key={reviewed.language + JSON.stringify(reviewed)}
            value={reviewed}
            approved={!!profile.approved[reviewed.language]}
            reviewTitle={
              review === "original"
                ? "Review your CV"
                : `Review the ${languageName[second]} translation`
            }
            disabled={!!busy}
            onSave={async (resume, nextApproved) => {
              const saved = await perform("Saving your CV details", () =>
                run({
                  type: "save-master",
                  resume,
                  approved: nextApproved,
                }),
              );
              if (!saved) return;
              setReview(undefined);
              if (review === "original") {
                const changed =
                  JSON.stringify(resume) !== JSON.stringify(details);
                if (!translation || changed) await translate();
                else if (!profile.approved[second]) setReview("translation");
              }
            }}
          />
        </div>
      )}

      <section
        className="sp-stack sp-attachments"
        aria-label="Additional documents"
      >
        <h2>Additional documents</h2>
        <div className="sp-upload-row">
          <div className="sp-field">
            <span className="sp-field-label">Document type</span>
            <Dropdown
              appearance="setup"
              label="Document type"
              value={attachmentKind}
              options={ATTACHMENT_KINDS.map((option) => ({
                ...option,
                disabled: uploadingAttachment,
              }))}
              onChange={setAttachmentKind}
            />
          </div>
          <div className="sp-field">
            <span className="sp-field-label">File</span>
            <div aria-live="polite">
              {attachment ? (
                <button
                  type="button"
                  className="sp-upload-filename"
                  aria-label={`Open ${attachment.filename}`}
                  title={attachment.filename}
                  onClick={() => openOriginal(attachment.id)}
                >
                  <FileText size={16} aria-hidden="true" />
                  <span>{attachment.filename}</span>
                </button>
              ) : (
                <span className="sp-upload-filename is-empty">
                  No file selected
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="sp-primary sp-small"
            disabled={!!busy}
            onClick={() =>
              void perform(UPLOADING_ATTACHMENT, () =>
                run({ type: "import", kind: attachmentKind, multiple: false }),
              )
            }
          >
            {uploadingAttachment ? (
              <LoaderCircle className="sp-spin" size={15} aria-hidden="true" />
            ) : (
              <Upload size={15} aria-hidden="true" />
            )}
            {uploadingAttachment
              ? "Uploading…"
              : attachment
                ? "Choose another file"
                : "Upload PDF"}
          </button>
        </div>
        <small>
          Falcon attaches these when its necessary or when an employer asks for
          that kind of document.
        </small>
      </section>
      {busy && busy !== ANALYZING && !uploadingAttachment && (
        <p className="sp-busy" role="status">
          <RefreshCw size={15} className="sp-spin" aria-hidden="true" />
          {busy}…
        </p>
      )}
    </div>
  );
}
