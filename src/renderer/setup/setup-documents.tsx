import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  Check,
  FileText,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  ApplyingMode,
  AttachmentChoice,
  CvProgress,
  Language,
  SetupDrafts,
  Snapshot,
} from "../../shared/types";
import {
  ATTACHMENT_KINDS,
  currentDocuments,
  kindLabel,
  nextAttachmentKind,
} from "../../shared/documents";
import { Dropdown } from "../ui/dropdown";
import { Question } from "./steps";
import { matchingCvPageCounts, setupCvDocuments, uploadedCvLayout } from "../../shared/setup-cv";
import { CvSetupPreviews } from "./setup-cv-preview";
import type { Run } from "../ui";

const setupAttachmentKinds = ATTACHMENT_KINDS.filter(
  ({ value }) => value !== "attachment_list" && value !== "employment_reference",
);

const cvStages: Record<CvProgress, [title: string, detail: string]> = {
  importing: ["Uploading your CV", "Adding your PDF to Falcon."],
  reading: ["Reading your CV", "Reading the text and page images in your PDF."],
  analyzing: [
    "Analyzing your CV",
    "Extracting your contact details, experience and education.",
  ],
  saving: [
    "Saving your CV details",
    "Adding the extracted details to your profile.",
  ],
  "preparing-compiler": ["Preparing LaTeX", "Getting the PDF compiler ready."],
  compiling: ["Compiling your LaTeX", "Turning your .tex file into a PDF."],
  translating: [
    "Translating your CV",
    "Preparing the other language using your LaTeX layout.",
  ],
  "rendering-previews": [
    "Preparing PDF previews",
    "Getting the English and German versions ready to review.",
  ],
};
const UPLOADING_ATTACHMENT = "Uploading document";
const SAVING_CV = "Approving your CVs";

type CvDraft = NonNullable<SetupDrafts["cv"]>;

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
  return [...rows.values()];
}

export function SetupDocuments({
  data,
  run,
  mode,
  dropCv: dropPdf,
  onCvProgress,
  busy,
  setBusy,
  cvDraft,
  setCvDraft,
  attachmentRows,
  setAttachmentRows,
  removeAttachments,
}: {
  data: Pick<Snapshot, "settings" | "documents" | "stagedAttachments">;
  run: Run;
  /* How Falcon applies, chosen at the start of setup: "as-is" sends the PDF,
     "tailored" adapts an uploaded LaTeX CV to each job. */
  mode: ApplyingMode;
  dropCv?: (file: File) => Promise<boolean>;
  onCvProgress?: (listener: (stage: CvProgress) => void) => () => void;
  busy: string;
  setBusy: (value: string) => void;
  cvDraft: CvDraft;
  setCvDraft: (change: (current: CvDraft) => CvDraft) => void;
  attachmentRows: AttachmentChoice[];
  setAttachmentRows: (
    update: (rows: AttachmentChoice[]) => AttachmentChoice[],
  ) => void;
  removeAttachments: (ids: string[], replacement?: AttachmentChoice) => void;
}) {
  const { profile } = data.settings;
  const tailored = mode === "tailored";
  // Only the PDF path accepts a dropped file; LaTeX goes through the dialog.
  const dropCv = tailored ? undefined : dropPdf;
  const [readFailed, setReadFailed] = useState(false);
  const [visiblePreviews, setVisiblePreviews] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState("");
  const choosingCv = useRef(false);
  const focusUpload = useRef<string | null>(null);
  const focusRemove = useRef<string | null>(null);
  const addDocument = useRef<HTMLButtonElement>(null);
  useEffect(() => onCvProgress?.(setBusy), [onCvProgress, setBusy]);
  const attachments = currentDocuments(data.documents).filter(
    (item) => item.kind !== "cv",
  );
  const [uploadingRow, setUploadingRow] = useState<string>();
  const cvs = setupCvDocuments(data.documents, profile, mode);
  const cvId =
    cvDraft.selectedId === null
      ? cvs[0]?.id
      : (cvDraft.selectedId ?? profile.source);
  const cv = cvs.find((item) => item.id === cvId) ?? cvs[0];
  const cvProgress = cvStages[busy as CvProgress];
  const loadingCv = Boolean(cvProgress);
  const details =
    cv && cv.id === profile.source && profile.masters[profile.originalLanguage];
  const layout =
    cv?.id === profile.source ? uploadedCvLayout(profile) : undefined;
  const matchingPages = !!layout && matchingCvPageCounts(layout);
  const approved = Boolean(matchingPages && profile.approved.en && profile.approved.de);
  const visible = Boolean(
    layout &&
    ["en", "de"].every((language) =>
      visiblePreviews.includes(layout.id + ":" + language),
    ),
  );

  function selectCv(id: string | null) {
    setCvDraft(() => ({ selectedId: id }));
  }

  function markPreviewReady(id: string, language: Language) {
    const version = id + ":" + language;
    setVisiblePreviews((current) =>
      current.includes(version) ? current : [...current, version],
    );
  }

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

  async function analyze(id?: string) {
    setReadFailed(false);
    setReadFailed(
      !(await perform("reading", () =>
        run({ type: "extract", ...(id ? { id } : {}) }),
      )),
    );
  }

  async function chooseCv() {
    if (busy || choosingCv.current) return;
    choosingCv.current = true;
    setDropError("");
    try {
      if (await run({ type: "import", kind: "cv" })) {
        selectCv(null);
        await analyze();
      }
    } finally {
      choosingCv.current = false;
      setBusy("");
    }
  }

  async function chooseLatex() {
    if (busy || choosingCv.current) return;
    choosingCv.current = true;
    setDropError("");
    if (!onCvProgress) setBusy("preparing-compiler");
    try {
      if (await run({ type: "upload-cv-latex" })) selectCv(null);
    } finally {
      choosingCv.current = false;
      setBusy("");
    }
  }

  /* Translates and renders both CVs again from the same .tex file */
  async function renderAgain() {
    if (busy || choosingCv.current) return;
    choosingCv.current = true;
    setDropError("");
    if (!onCvProgress) setBusy("translating");
    try {
      await run({ type: "rebuild-cv-layout" });
    } finally {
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
    const added = await perform("importing", () =>
      dropCv(event.dataTransfer.files[0]),
    );
    if (!added) return;
    selectCv(null);
    await analyze();
  }

  function openOriginal(id: string) {
    void run({ type: "open-file", group: "originals", id });
  }

  async function uploadAttachment(id: string) {
    if (busy) return;
    setUploadingRow(id);
    try {
      const added = await perform(UPLOADING_ATTACHMENT, () =>
        run({ type: "stage-attachment", id }),
      );
      if (!added && focusRemove.current === id) focusRemove.current = null;
    } finally {
      setUploadingRow(undefined);
    }
  }

  return (
    <div className="sp-stack sp-documents">
      <Question
        title={
          tailored
            ? "Which CV should Falcon tailor?"
            : "Which CV should Falcon send?"
        }
        hint={
          tailored
            ? "One self-contained LaTeX file. Falcon keeps your layout and adapts the content to each job."
            : "The original PDF of your CV. Falcon sends it unchanged with every application."
        }
      >
      <div
        className="sp-stack sp-cv-slot"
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
        {cvProgress ? (
          <div className="sp-drop is-loading" role="status" aria-atomic="true">
            <span className="sp-drop-progress">
              <LoaderCircle className="sp-spin" size={22} aria-hidden="true" />
            </span>
            <strong>{cvProgress[0]}…</strong>
            <small>{cvProgress[1]}</small>
          </div>
        ) : tailored ? (
          layout && cv ? (
            <div className="sp-file sp-cv-file">
              <span className="sp-file-icon">
                <FileText size={18} aria-hidden="true" />
              </span>
              <div className="sp-cv-name">
                <strong>{layout.uploadedSource ?? cv.filename}</strong>
                <small>Falcon adapts this LaTeX CV to each job.</small>
              </div>
              <button
                type="button"
                className="sp-quiet"
                disabled={!!busy}
                onClick={() => void chooseLatex()}
              >
                Change .tex
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="sp-drop"
              disabled={!!busy}
              onClick={() => void chooseLatex()}
            >
              <span className="sp-file-icon">
                <Upload size={18} aria-hidden="true" />
              </span>
              <span className="sp-drop-text">
                <strong>Upload your .tex file</strong>
                <small>Choose the LaTeX file of your CV.</small>
              </span>
            </button>
          )
        ) : cv ? (
          <div
            className="sp-file sp-cv-file"
            data-dragging={dragging || undefined}
          >
            <span className="sp-file-icon">
              <FileText size={18} aria-hidden="true" />
            </span>
            <div className="sp-cv-name">
              {cvs.length > 1 && !busy ? (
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
              <small>Falcon sends this exact PDF with every application.</small>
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
              Choose another PDF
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
            <span className="sp-file-icon">
              <Upload size={18} aria-hidden="true" />
            </span>
            <span className="sp-drop-text">
              <strong>Upload your PDF</strong>
              <small>
                {dropCv
                  ? "Choose the file, or drop it here."
                  : "Choose the PDF of your CV."}
              </small>
            </span>
          </button>
        )}
        {dropError && (
          <p className="sp-warn" role="alert">
            {dropError}
          </p>
        )}
        {!tailored && cv && !details && !busy && (
          <div className="sp-notice is-error">
            <span>
              <strong>
                {readFailed
                  ? "Falcon couldn’t analyze this CV"
                  : "This CV is ready to analyze"}
              </strong>
              <small>
                {readFailed
                  ? "Check the message above, then try again or choose another PDF."
                  : "Analyze it to pick up where you left off."}
              </small>
            </span>
            <button
              type="button"
              className="sp-quiet"
              onClick={() => void analyze(cv.id)}
            >
              <RefreshCw size={14} aria-hidden="true" />{" "}
              {readFailed ? "Try again" : "Analyze CV"}
            </button>
          </div>
        )}
      </div>
      </Question>

      {tailored && busy === SAVING_CV && (
        <div className="sp-cv-progress" role="status">
          <LoaderCircle className="sp-spin" size={20} aria-hidden="true" />
          <strong>{busy}…</strong>
        </div>
      )}
      {tailored && layout && !loadingCv && (
        <section className="sp-stack sp-cv-previews" aria-label="CV previews">
          <Question
            title="Do your CVs look right?"
            hint="Check how your CV looks in English and German, then approve it."
            action={
              <>
                <button
                  type="button"
                  className="sp-ghost sp-compact-action"
                  disabled={!!busy}
                  title="Translate and render both CVs again from the same file"
                  onClick={() => void renderAgain()}
                >
                  <RefreshCw size={13} aria-hidden="true" /> Render again
                </button>
                {approved ? (
                  <span className="sp-cv-approved">
                    <Check size={15} aria-hidden="true" /> Approved
                  </span>
                ) : (
                  <button
                    className="sp-primary sp-small"
                    type="button"
                    disabled={!!busy || !visible || !matchingPages}
                    onClick={() =>
                      void perform(SAVING_CV, () =>
                        run({ type: "accept-cv-layout", layoutId: layout.id }),
                      )
                    }
                  >
                    <Check size={15} aria-hidden="true" /> Approve CVs
                  </button>
                )}
              </>
            }
          >
          <CvSetupPreviews
            key={layout.id}
            layout={layout}
            onReady={(language) => markPreviewReady(layout.id, language)}
            onOpen={(language) => void run({ type: "open-cv-layout", language })}
          />
          </Question>
        </section>
      )}

      <Question
        title="Anything else Falcon should attach?"
        hint="Certificates, reference letters and the like. Falcon attaches them when an employer asks for that kind of document."
      >
      <div className="sp-stack sp-attachments">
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
                <Dropdown
                  appearance="setup"
                  label="Document type"
                  value={row.kind}
                  valueLabel={kindLabel(row.kind)}
                  options={setupAttachmentKinds.map((option) => ({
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
              <div
                className="sp-upload-actions"
                data-filled={!!file || undefined}
              >
                <button
                  type="button"
                  className="sp-primary sp-upload-action"
                  disabled={!!busy || !!file}
                  aria-hidden={!!file || undefined}
                  ref={(button) => {
                    if (button && focusUpload.current === row.id) {
                      focusUpload.current = null;
                      button.focus({ preventScroll: true });
                    }
                  }}
                  onClick={(event) => {
                    if (document.activeElement === event.currentTarget)
                      focusRemove.current = row.id;
                    void uploadAttachment(row.id);
                  }}
                >
                  {uploading ? (
                    <LoaderCircle
                      className="sp-spin"
                      size={14}
                      aria-hidden="true"
                    />
                  ) : (
                    <Upload size={14} aria-hidden="true" />
                  )}
                  {uploading ? "Uploading…" : "Upload"}
                </button>
                <button
                  type="button"
                  className={`sp-quiet sp-upload-remove${file ? " is-filled" : ""}`}
                  aria-label={
                    file ? undefined : `Delete additional document ${index + 1}`
                  }
                  title={file ? undefined : "Delete document"}
                  disabled={!!busy}
                  ref={(button) => {
                    if (
                      button &&
                      file &&
                      !busy &&
                      focusRemove.current === row.id
                    ) {
                      focusRemove.current = null;
                      button.focus({ preventScroll: true });
                    }
                  }}
                  onClick={(event) => {
                    const focused =
                      document.activeElement === event.currentTarget;
                    if (!file) {
                      if (focused)
                        addDocument.current?.focus({ preventScroll: true });
                      removeAttachments([row.id]);
                      return;
                    }
                    const replacement = { ...row, id: crypto.randomUUID() };
                    if (focused) focusUpload.current = replacement.id;
                    removeAttachments([row.id], replacement);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {file && <span>Remove</span>}
                </button>
              </div>
            </div>
          );
        })}
        <div className="sp-attachment-actions">
          <button
            type="button"
            className="sp-ghost sp-compact-action"
            ref={addDocument}
            disabled={!!busy}
            onClick={() => {
              const id = crypto.randomUUID();
              setAttachmentRows((rows) => [
                ...rows,
                { id, kind: nextAttachmentKind(rows, setupAttachmentKinds) },
              ]);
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
      </div>
      </Question>
    </div>
  );
}
