import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { Application, Draft, Job } from "../../shared/types";
import { Dropdown } from "../dropdown";
import {
  date,
  ErrorMessage,
  Field,
  Loading,
  SaveActions,
  SaveButton,
  type ScreenProps,
} from "../ui";
import { useDash } from "./state";
export function PdfPreview({
  draft,
  file,
  close,
  open,
}: {
  draft: Draft;
  file: string;
  close: () => void;
  open: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  const canvases = useRef<HTMLDivElement>(null);
  const [failure, setFailure] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    section.current?.focus();
    let ended = false;
    let destroy: (() => void) | undefined;
    const host = canvases.current;
    async function render() {
      const [pdfjs, worker, buffer] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        window.falcon.preview(draft.id, file),
      ]);
      if (ended || !host) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const loading = pdfjs.getDocument({
        data: buffer,
        isEvalSupported: false,
        useSystemFonts: true,
      });
      destroy = () => {
        void loading.destroy();
      };
      const pdf = await loading.promise;
      for (let index = 1; index <= pdf.numPages; index++) {
        if (ended) return;
        const page = await pdf.getPage(index);
        const viewport = page.getViewport({ scale: 1.25 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.setAttribute(
          "aria-label",
          `PDF page ${index} of ${pdf.numPages}`,
        );
        await page.render({ canvas, viewport }).promise;
        if (!ended) host.append(canvas);
      }
      if (!ended) setReady(true);
    }
    void render().catch(() => {
      if (!ended)
        setFailure(
          "The preview could not render. Open the PDF in your system viewer.",
        );
    });
    return () => {
      ended = true;
      destroy?.();
      host?.replaceChildren();
    };
  }, [draft.id, file]);
  return (
    <section
      className="preview legacy"
      ref={section}
      tabIndex={-1}
      aria-label={file === "cv.pdf" ? "CV preview" : "Cover letter preview"}
    >
      <header className="panel-heading">
        <h3>{file === "cv.pdf" ? "CV preview" : "Cover letter preview"}</h3>
        <div className="actions">
          <button onClick={open}>Open original draft PDF</button>
          <button onClick={close}>Close preview</button>
        </div>
      </header>
      {failure ? (
        <ErrorMessage message={failure} />
      ) : (
        !ready && <Loading>Rendering PDF…</Loading>
      )}
      <div
        className="pdf-pages"
        ref={canvases}
        tabIndex={ready ? 0 : undefined}
        role="region"
        aria-label="Document pages"
      />
    </section>
  );
}

export function ApplicationDetails({
  item,
  job,
  data,
  run,
}: ScreenProps & { item?: Application; job: Job }) {
  const [record, setRecord] = useState(false);
  const [submitted, setSubmitted] = useState(
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Berlin",
      dateStyle: "short",
    }).format(new Date()),
  );
  const [reference, setReference] = useState(item?.reference ?? "");
  const [actualAnswers, setActualAnswers] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>(
    item?.preparedAnswers ?? {},
  );
  const mayRecord = ["entry-point", "uncertain", "needs-input"].includes(
    item?.state ?? "entry-point",
  );
  const running = data.queues.some(
    ({ jobId, lane, state }) =>
      jobId === job.id &&
      lane === "applying" &&
      ["queued", "running", "waiting"].includes(state),
  );
  const mayResume =
    item?.autoSubmit &&
    item?.draftId &&
    !running &&
    (item?.state === "entry-point" ||
      (item?.state === "needs-input" && !item?.questions?.length));
  return (
    <div className="job-detail legacy">
      <p>
        {item?.details ||
          (item
            ? "The applying queue is preparing this job."
            : "Record a submission you sent outside Falcon.")}
      </p>
      {item?.submittedAt && (
        <p>
          Submitted {date(item?.submittedAt)}
          {item?.reference && ` · Reference ${item?.reference}`}
        </p>
      )}
      <div className="actions">
        {mayResume && (
          <button
            className="primary"
            onClick={() => void run({ type: "resume-application", id: job.id })}
          >
            Resume application
          </button>
        )}
        {item?.state === "entry-point" && !item?.autoSubmit && (
          <button
            className="primary"
            onClick={() =>
              void run({
                type: "open-entry",
                id: job.id,
                browser: data.browser === "ready" ? "neo" : "system",
              })
            }
          >
            <ExternalLink size={15} /> Open application entry
          </button>
        )}

        {item?.state === "entry-point" && !item?.autoSubmit && (
          <button
            onClick={() =>
              void run({ type: "application-uncertain", id: job.id })
            }
          >
            Mark outcome uncertain
          </button>
        )}
        {mayRecord && !running && (
          <button aria-expanded={record} onClick={() => setRecord(!record)}>
            Record a submission
          </button>
        )}
      </div>
      {item?.state === "needs-input" && item.loginOrigin && !running && (
        <PortalLogin jobId={job.id} origin={item.loginOrigin} />
      )}
      {item?.state === "needs-input" && !!item?.questions?.length && (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void run({ type: "application-answers", id: job.id, answers });
          }}
        >
          {item?.questions.map((question) => (
            <Field label={question.label} key={question.key}>
              <textarea
                required
                rows={2}
                value={
                  answers[question.key] ??
                  item?.preparedAnswers?.[question.key] ??
                  ""
                }
                onChange={(event) =>
                  setAnswers({ ...answers, [question.key]: event.target.value })
                }
              />
            </Field>
          ))}
          <SaveActions>
            <SaveButton className="primary" type="submit">
              Save answers and continue
            </SaveButton>
          </SaveActions>
        </form>
      )}
      {record && (
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await run({
                type: "record-application",
                id: job.id,
                submittedAt: submitted,
                reference,
                actualAnswers,
              })
            )
              setRecord(false);
          }}
        >
          <div className="fields">
            <Field label="Submitted date">
              <input
                type="date"
                value={submitted}
                onChange={(event) => setSubmitted(event.target.value)}
                required
              />
            </Field>
            <Field label="Employer reference">
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </Field>
          </div>
          <Field
            label="Actual form answers"
            note="Record the answers you submitted."
          >
            <textarea
              rows={3}
              value={actualAnswers}
              onChange={(event) => setActualAnswers(event.target.value)}
            />
          </Field>
          <SaveActions>
            <SaveButton type="submit" className="primary">
              Save submission record
            </SaveButton>
          </SaveActions>
        </form>
      )}
      {data.reminders.includes(job.id) && (
        <div className="reminder">
          <strong>Follow-up due</strong>
          <div className="actions">
            {(
              [
                ["resolve", "Mark resolved"],
                ["snooze", "Snooze one business day"],
                ["dismiss", "Dismiss"],
              ] as const
            ).map(([action, label]) => (
              <button
                key={action}
                onClick={() =>
                  void run({ type: "reminder", id: job.id, action })
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {["submitted", "uncertain", "interview", "rejected", "offer"].includes(
        item?.state ?? "",
      ) && (
        <SaveActions>
          <SaveButton
            type="button"
            onClick={() =>
              void run({ type: "application-receipt", id: job.id })
            }
          >
            Save receipt
          </SaveButton>
        </SaveActions>
      )}
    </div>
  );
}

function PortalLogin({ jobId, origin }: { jobId: number; origin: string }) {
  const { data, go, run } = useDash();
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const options = data.connections
    .filter((login) => login.kind === "site" && login.identity)
    .map(({ id, label, identity }) => ({
      value: id,
      label: label === identity ? label : `${label} · ${identity}`,
    }));
  const login = options.find((option) => option.value === selected);
  if (!options.length)
    return (
      <button type="button" onClick={() => go("connections", "sites")}>
        Add a saved login
      </button>
    );
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!login || busy) return;
        setBusy(true);
        try {
          await run({
            type: "use-portal-login",
            id: jobId,
            connectionId: login.value,
          });
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field
        label={`Saved login for ${new URL(origin).host}`}
        note="Falcon remembers this choice for future applications on this portal."
      >
        <Dropdown
          value={login?.value ?? ""}
          options={options}
          placeholder="Choose a saved login"
          onChange={setSelected}
        />
      </Field>
      <SaveActions>
        <SaveButton
          type="submit"
          className="primary"
          disabled={!login || busy}
          saving={busy}
        >
          Use login and continue
        </SaveButton>
      </SaveActions>
    </form>
  );
}
