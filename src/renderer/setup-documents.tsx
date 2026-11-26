import {
  useRef,
  useState,
  type Dispatch,
  type DragEvent,
  type SetStateAction,
} from "react";
import {
  FileText,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import type { AttachmentChoice, Language, Snapshot } from "../shared/types";
import { ATTACHMENT_KINDS, currentDocuments } from "../shared/documents";
import { Dropdown } from "./dropdown";
import { MasterEditor } from "./settings";
import { languageName, type Run } from "./ui";

const ANALYZING = "Analyzing your CV";
const IMPORTING_CV = "Uploading your CV";
const CHECKING_FORMAT = "Preparing CV review";
const UPLOADING_ATTACHMENT = "Uploading document";

const emptyAttachmentRow = (): AttachmentChoice => ({
  id: crypto.randomUUID(),
  kind: "recommendation",
});

export function initialAttachmentRows({
  documents,
  stagedAttachments,
}: Pick<Snapshot, "documents" | "stagedAttachments">) {
  const rows = new Map<string, AttachmentChoice>();
  for (const item of [...documents].reverse()) {
    if (item.kind === "cv") continue;
    const id = item.attachmentSlot ?? item.id;
    rows.set(id, { id, kind: item.kind });
  }
  for (const { id } of stagedAttachments ?? []) {
    if (!rows.has(id)) rows.set(id, { id, kind: "recommendation" });
  }
  return rows.size ? [...rows.values()] : [emptyAttachmentRow()];
}

export function SetupDocuments({
  data,
  run,
  dropCv,
  onCvSelected,
  busy,
  setBusy,
  attachmentRows,
  setAttachmentRows,
  removeAttachments,
}: {
  data: Pick<Snapshot, "settings" | "documents" | "stagedAttachments">;
  run: Run;
  dropCv?: (file: File) => Promise<boolean>;
  onCvSelected?: (listener: () => void) => () => void;
  busy: string;
  setBusy: (value: string) => void;
  attachmentRows: AttachmentChoice[];
  setAttachmentRows: Dispatch<SetStateAction<AttachmentChoice[]>>;
  removeAttachments: (ids: string[]) => void;
}) {
  const { profile } = data.settings;
  const [cvId, selectCv] = useState<string>();
  const [readFailed, setReadFailed] = useState(false);
  const [translateFailed, setTranslateFailed] = useState(false);
  const [review, setReview] = useState<"original" | "translation">();
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState("");
  const choosingCv = useRef(false);
  const attachments = currentDocuments(data.documents).filter(
    (item) => item.kind !== "cv",
  );
  const [uploadingRow, setUploadingRow] = useState<string>();
  const cvs = data.documents.filter((item) => item.kind === "cv");
  const cv = cvs.find((item) => item.id === cvId) ?? cvs[0];
  const loadingCv = busy === IMPORTING_CV || busy === ANALYZING;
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
    if (busy || choosingCv.current) return;
    choosingCv.current = true;
    setDropError("");
    const unsubscribe = onCvSelected?.(() => setBusy(IMPORTING_CV));
    try {
      if (await run({ type: "import", kind: "cv" })) {
        selectCv(undefined);
        await analyze();
      }
    } finally {
      unsubscribe?.();
      choosingCv.current = false;
      setBusy("");
    }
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
    const added = await perform(IMPORTING_CV, () =>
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
      await perform(CHECKING_FORMAT, () => run({ type: "refresh-cv-format" }));
    setReview(version);
  }

  async function uploadAttachment(id: string) {
    if (busy) return;
    setUploadingRow(id);
    try {
      await perform(UPLOADING_ATTACHMENT, () =>
        run({ type: "stage-attachment", id }),
      );
    } finally {
      setUploadingRow(undefined);
    }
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
        {loadingCv ? (
          <div className="sp-drop is-loading" role="status">
            <span className="sp-drop-progress">
              <LoaderCircle className="sp-spin" size={22} aria-hidden="true" />
            </span>
            <strong>{busy}…</strong>
            <small>
              {busy === ANALYZING
                ? "Reading the details in your PDF."
                : "Adding your PDF to Falcon."}
            </small>
          </div>
        ) : cv ? (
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

      {details && !review && !loadingCv && (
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
              {busy === CHECKING_FORMAT
                ? "Preparing review…"
                : "Review CV details"}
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

      {canTranslate && !review && !loadingCv && (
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

      {review && reviewed && !loadingCv && (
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
        {attachmentRows.map((row, index) => {
          const staged = data.stagedAttachments?.find(
            (item) => item.id === row.id,
          );
          const file =
            staged ??
            attachments.find(
              (item) => (item.attachmentSlot ?? item.id) === row.id,
            );
          const uploading = uploadingRow === row.id;
          return (
            <div
              className="sp-upload-row"
              role="group"
              aria-label={`Additional document ${index + 1}`}
              key={row.id}
            >
              <div className="sp-field">
                <span className="sp-field-label">Document type</span>
                <Dropdown
                  appearance="setup"
                  label="Document type"
                  value={row.kind}
                  options={ATTACHMENT_KINDS.map((option) => ({
                    ...option,
                    disabled: !!busy,
                  }))}
                  onChange={(kind) =>
                    setAttachmentRows((rows) =>
                      rows.map((entry) =>
                        entry.id === row.id ? { ...entry, kind } : entry,
                      ),
                    )
                  }
                />
              </div>
              <div className="sp-field">
                <span className="sp-field-label">File</span>
                <div aria-live="polite">
                  {file ? (
                    <button
                      type="button"
                      className="sp-upload-filename"
                      aria-label={`Open ${file.filename}`}
                      title={file.filename}
                      onClick={() =>
                        staged
                          ? void run({
                              type: "open-staged-attachment",
                              id: row.id,
                            })
                          : openOriginal(file.id)
                      }
                    >
                      <FileText size={16} aria-hidden="true" />
                      <span>{file.filename}</span>
                    </button>
                  ) : (
                    <span className="sp-upload-filename is-empty">
                      No file selected
                    </span>
                  )}
                </div>
              </div>
              <div className="sp-upload-actions">
                <button
                  type="button"
                  className="sp-primary sp-small"
                  disabled={!!busy}
                  onClick={() => void uploadAttachment(row.id)}
                >
                  {uploading ? (
                    <LoaderCircle
                      className="sp-spin"
                      size={15}
                      aria-hidden="true"
                    />
                  ) : (
                    <Upload size={15} aria-hidden="true" />
                  )}
                  {uploading
                    ? "Uploading…"
                    : file
                      ? "Choose another file"
                      : "Upload PDF"}
                </button>
                <button
                  type="button"
                  className="sp-ghost sp-remove-document"
                  aria-label={`Delete additional document ${index + 1}`}
                  title="Delete document"
                  disabled={!!busy}
                  onClick={() => removeAttachments([row.id])}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
        <div className="sp-attachment-actions">
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            disabled={!!busy}
            onClick={() => {
              const row = emptyAttachmentRow();
              setAttachmentRows((rows) => [...rows, row]);
            }}
          >
            <Plus size={13} aria-hidden="true" /> Add document
          </button>
          {attachmentRows.length > 1 && (
            <button
              type="button"
              className="sp-ghost sp-compact-action"
              disabled={!!busy}
              onClick={() =>
                removeAttachments(attachmentRows.map(({ id }) => id))
              }
            >
              <Trash2 size={13} aria-hidden="true" /> Delete all
            </button>
          )}
        </div>
        <small>
          Falcon attaches these when its necessary or when an employer asks for
          that kind of document.
        </small>
      </section>
      {busy &&
        !loadingCv &&
        busy !== UPLOADING_ATTACHMENT &&
        busy !== CHECKING_FORMAT && (
          <p className="sp-busy" role="status">
            <RefreshCw size={15} className="sp-spin" aria-hidden="true" />
            {busy}…
          </p>
        )}
    </div>
  );
}
