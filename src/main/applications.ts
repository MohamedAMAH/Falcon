import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { currentDocuments } from "../shared/documents.js";
import type {
  Answers,
  Application,
  ApplicationQuestion,
  DocumentRecord,
  Job,
  QueueItem,
  Settings,
} from "../shared/types.js";
import { canonicalRoute, folderName, type Store } from "./store.js";
import {
  requestModel,
  subscriptionRoutePause,
  type SessionRunner,
} from "./subscription.js";
import { ModelApiUnavailable, type ModelApi } from "./model-api.js";
import { applyingSkill } from "./skills/applying.js";
import { applicantAnswer, applicantFacts } from "./application-facts.js";
import { expectedPay } from "./advertised-pay.js";
import { writeJobCoverLetter } from "./documents.js";
import { cvLayoutPdfPath } from "./cv-latex.js";
import {
  inspectHtml,
  publicAddress,
  publicGet,
  recheckPosting,
  type Transport,
} from "./sources.js";

export function dateInBerlin(time: Date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(time);
}
export function relativeDate(base: string, calendarDays: number) {
  const date = new Date(base + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + calendarDays);
  return date.toISOString().slice(0, 10);
}

function isWeekday(date: string) {
  const day = new Date(date + "T12:00:00Z").getUTCDay();
  return day >= 1 && day <= 5;
}

export function addBusinessDays(date: string, days: number) {
  let result = date;
  while (days > 0) {
    result = relativeDate(result, 1);
    if (isWeekday(result)) days--;
  }
  return result;
}
export function dueReminders(
  applications: Application[],
  today = dateInBerlin(),
) {
  if (!isWeekday(today)) return [];
  return applications.filter(
    (item) =>
      item.state === "submitted" &&
      item.submittedAt &&
      !item.dismissed &&
      (!item.snoozedUntil || item.snoozedUntil <= today) &&
      addBusinessDays(dateInBerlin(new Date(item.submittedAt)), 5) <= today,
  );
}

const takesHourlyRate = (opportunity: Job["opportunity"]) =>
  opportunity === "Werkstudent" || opportunity === "Teilzeit";
const salaryKeys = ["hourlySalary", "annualSalary"] as const;
const historicalPay =
  /\b(?:current|previous|last|existing|aktuell\w*|bisherig\w*|derzeitig\w*|letzt\w*)\b.{0,28}\b(?:salary|pay|wage|compensation|gehalt|bruttogehalt|jahresgehalt|stundenlohn|vergütung)\b/i;
export const asksForHistoricalPay = (label: string) => historicalPay.test(label);

export function expectedSalaryKey(label: string, opportunity: Job["opportunity"]) {
  if (asksForHistoricalPay(label)) return;
  if (/hourly (?:rate|pay|salary|wage)|stundenlohn|stundenvergütung|(?:per|pro) (?:hour|stunde)/i.test(label))
    return "hourlySalary";
  if (/annual salary|yearly salary|jahresgehalt|jahresvergütung|(?:per|pro) (?:year|jahr)/i.test(label))
    return "annualSalary";
  if (/salary|gehalt|compensation|vergütung|expected (?:pay|earnings)|gewünschter lohn/i.test(label))
    return takesHourlyRate(opportunity) ? "hourlySalary" : "annualSalary";
}

export function formAnswers(
  answers: Answers,
  opportunity: Job["opportunity"],
  date = dateInBerlin(),
  description?: string,
) {
  const availability =
    answers.availability === "immediate"
      ? "Immediately"
      : answers.availability === "relative" && answers.relativeWeeks !== null
        ? relativeDate(date, 7 * answers.relativeWeeks)
        : "";
  return {
    ...answers.extra,
    availability,
    annualSalary:
      opportunity === "Vollzeit"
        ? expectedPay(answers.annualSalary, answers.useAdvertisedAnnualPay, "year", description)
        : "",
    hourlySalary:
      takesHourlyRate(opportunity)
        ? expectedPay(answers.hourlySalary, answers.useAdvertisedHourlyPay, "hour", description)
        : "",
  };
}

export function chooseAttachments(
  requests: { name: string; kind: DocumentRecord["kind"]; required: boolean }[],
  available: DocumentRecord[],
) {
  const current = currentDocuments(available);
  const used = new Set<string>();
  return requests.map((request) => {
    const matches = current.filter(
      (item) => item.kind === request.kind && !used.has(item.id),
    );
    // Documents are newest first, so a specific kind gets the latest upload.
    // "Other" stays ambiguous unless exactly one such document exists.
    const chosen =
      request.kind !== "other" || matches.length === 1
        ? (matches[0] ?? null)
        : null;
    if (chosen) used.add(chosen.id);
    return {
      ...request,
      id: chosen?.id ?? null,
      blocked: !chosen && request.required,
    };
  });
}

export const newApplication = (
  jobId: number,
  route: string,
  draftId: number | null,
): Application => ({
  jobId,
  route,
  draftId,
  state: "queued",
  details: "",
  reference: null,
  thread: null,
  submittedAt: null,
  remindedOn: null,
  snoozedUntil: null,
  dismissed: false,
});

export function applicationVersion(
  app: Pick<Application, "draftId" | "originalCvId" | "approvedCv">,
) {
  if (app.approvedCv)
    return `approved-${app.approvedCv.layoutId}-${app.approvedCv.language}`;
  if (app.originalCvId) return `original-${app.originalCvId}`;
  return app.draftId ? `draft-${app.draftId}` : null;
}

export function hasPreparedApplicationFiles(app: Application) {
  return app.originalCvId || app.approvedCv
    ? app.preparedAnswers !== undefined
    : !!app.draftId;
}

type ApplicationCv = number | { originalCvId: string } |
  { approvedCv: NonNullable<Application["approvedCv"]> };

export function queueApplication(
  store: Store,
  jobId: number,
  selected?: ApplicationCv,
  autoSubmit = false,
  allowDraftPreparation = false,
) {
  const job = store.reviewableJob(jobId);
  const route = canonicalRoute(job.route ?? job.url);
  if (
    store.row(
      "SELECT job_id FROM applications WHERE route=? AND job_id<>?",
      route,
      jobId,
    )
  )
    throw new Error(
      "This application route is already tracked under another job.",
    );
  const existing = store.application(jobId);
  if (
    existing &&
    (["uncertain", "submitted", "rejected", "interview", "offer"].includes(
      existing.state,
    ) ||
      (existing.autoSubmit &&
        hasPreparedApplicationFiles(existing) &&
        ["entry-point", "needs-input"].includes(existing.state)))
  )
    throw new Error(
      "Review the existing application before starting another attempt.",
    );
  if (store.active("applying", jobId)) return;
  const { profile } = store.settings();
  const approvedCv = typeof selected === "object" && "approvedCv" in selected
    ? selected.approvedCv
    : undefined;
  const originalCvId =
    approvedCv ? undefined : profile.cvMode === "original-pdf"
      ? profile.source
      : typeof selected === "object" && "originalCvId" in selected
        ? selected.originalCvId
        : undefined;
  const directCv = Boolean(approvedCv || originalCvId);
  if (profile.cvMode === "original-pdf" && !directCv)
    throw new Error("Upload a PDF CV before applying.");
  if (
    originalCvId &&
    !store
      .documents()
      .some(({ id, kind }) => id === originalCvId && kind === "cv")
  )
    throw new Error("Choose an original CV in Profile and CV before applying.");
  const draft =
    !directCv && typeof selected === "number"
      ? store.draft(selected)
      : null;
  let revision = directCv ? null : store.activeTask("tailoring", jobId);
  const reviewDraft =
    allowDraftPreparation &&
    !directCv &&
    (!!revision || !draft?.approvedAt || draft.status !== "ready");
  if (!approvedCv && profile.cvMode === "latex" && !draft?.approvedAt && !reviewDraft)
    throw new Error("Approve a tailored CV for this job before applying.");
  if (
    !directCv &&
    typeof selected === "number" &&
    (!draft || draft.jobId !== jobId)
  )
    throw new Error("Choose a draft belonging to this job.");
  store.atomic(() => {
    store.run("DELETE FROM kv WHERE key=?", `application-browser:${jobId}`);
    if (
      !draft &&
      !directCv &&
      !revision &&
      (reviewDraft || !store.drafts().some((item) => item.jobId === jobId))
    ) {
      store.enqueue("tailoring", jobId);
      revision = store.activeTask("tailoring", jobId);
    }
    store.saveApplication({
      ...newApplication(jobId, route, revision ? null : (draft?.id ?? null)),
      ...(originalCvId && { originalCvId }),
      ...(approvedCv && { approvedCv }),
      details: approvedCv
        ? "Queued with your approved CV."
        : originalCvId
        ? "Preparing the application with your original CV."
        : revision
          ? "Waiting for this job’s tailoring."
          : reviewDraft
            ? "Waiting for your approval of the tailored CV."
            : "",
      autoSubmit: autoSubmit && !reviewDraft,
    });
    store.enqueue("applying", jobId, {
      draftId: revision ? undefined : draft?.id,
      tailoringTaskId: revision?.id,
      ...(reviewDraft && { reviewDraft: true }),
    });
  });
}

export async function prepareApplication(
  store: Store,
  root: string,
  task: QueueItem,
  settings: Settings,
  transport?: Transport,
  runner?: SessionRunner,
  api?: ModelApi,
) {
  const job = store.job(task.jobId);
  const app = store.application(job.id);
  if (!app || app.state !== "queued") return;
  const directCv = Boolean(app.originalCvId || app.approvedCv);
  if (!directCv && store.active("tailoring", job.id))
    return { wait: "Waiting for this job’s tailoring to finish." };
  const draft = directCv
    ? null
    : task.payload.tailoringTaskId
      ? store.draftForTask(task.payload.tailoringTaskId)
      : task.payload.draftId
        ? store.draft(task.payload.draftId)
        : store.drafts().find((item) => item.jobId === job.id);
  const block = (details: string) =>
    store.saveApplication({ ...app, state: "needs-input", details });
  const originalCv = app.originalCvId
    ? store
        .documents()
        .find(({ id, kind }) => id === app.originalCvId && kind === "cv")
    : undefined;
  if (app.originalCvId && !originalCv)
    return block("Falcon could not find the original CV for this application.");
  if (!directCv && (!draft || draft.status !== "ready"))
    return block(
      task.payload.tailoringTaskId
        ? "The requested tailoring did not produce a ready draft. Review the result and choose a version before continuing."
        : "Review a ready draft before continuing.",
    );
  if (
    !directCv &&
    (settings.profile.cvMode === "latex" || task.payload.reviewDraft) &&
    !draft?.approvedAt
  )
    return block("Approve a tailored CV for this job before applying.");
  if (job.decision?.verdict === "Filtered out")
    return block("Review or reverse the job’s exclusion before applying.");
  const live = await recheckPosting(job, transport);
  const route = canonicalRoute(live.entry ?? live.route ?? live.href);
  if (!transport) await publicAddress(route);
  if (
    store.row(
      "SELECT job_id FROM applications WHERE route=? AND job_id<>?",
      route,
      job.id,
    )
  )
    return block("Another job already uses this application route.");
  const folder = join(root, "applications", folderName(job));
  const selection = { ...app, draftId: draft?.id ?? null };
  const version = join(folder, applicationVersion(selection)!);
  await mkdir(version, { recursive: true });
  const packetFiles: string[] = [];
  const approved = app.approvedCv;
  const sourcePath = approved
    ? cvLayoutPdfPath(root, approved.layoutId, approved.language)
    : originalCv
      ? join(root, "originals", originalCv.id, originalCv.filename)
      : null;
  if (sourcePath) {
    try {
      await copyFile(
        sourcePath,
        join(version, "cv.pdf"),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return block(
        approved
          ? "Falcon could not find the approved CV for this application."
          : "Falcon could not find the original CV for this application.",
      );
    }
    if (settings.profile.coverLetter === true) {
      const letter = await writeJobCoverLetter(
        store,
        settings,
        { ...job, description: live.description || job.description },
        runner,
        api,
      );
      if (letter.pages !== 1)
        return block(
          "Falcon could not fit the cover letter on one page. Retry the application.",
        );
      await writeFile(join(version, "cover-letter.pdf"), letter.buffer);
      packetFiles.push("cv.pdf", "cover-letter.pdf");
    }
  } else if (draft) {
    const files = draft.files.filter(
      (file) =>
        file !== "cover-letter.pdf" || settings.profile.coverLetter !== false,
    );
    await Promise.all(
      files.map((file) =>
        copyFile(join(draft.folder, file), join(version, file)),
      ),
    );
    packetFiles.push(...files);
  }
  if (
    packetFiles.length > 0 &&
    /combined pdf|single pdf|ein(?:e[rm]?)? pdf|einer datei/i.test(
      job.description,
    )
  ) {
    const combined = await PDFDocument.create();
    for (const file of packetFiles) {
      const pdf = await PDFDocument.load(await readFile(join(version, file)));
      for (const page of await combined.copyPages(pdf, pdf.getPageIndices()))
        combined.addPage(page);
    }
    await writeFile(join(version, "application.pdf"), await combined.save());
  }
  let questions = live.questions;
  let attachments = live.attachments;
  if (live.entry && live.entry !== live.href) {
    try {
      const entry = await publicGet(live.entry, transport);
      if (entry.response.ok) {
        const details = inspectHtml(await entry.response.text(), entry.href);
        questions = details.questions;
        attachments = details.attachments;
      }
    } catch {
      /* The public entry remains available for manual review. */
    }
  }
  const savedAnswers = formAnswers(
    settings.answers,
    job.opportunity,
    undefined,
    live.description || job.description,
  );
  const facts = applicantFacts(settings.profile, job, dateInBerlin());
  const answers = Object.assign(
    Object.create(null) as Record<string, string>,
    savedAnswers,
  );
  const documents = store
    .documents()
    .filter(
      ({ kind }) =>
        kind !== "cover_letter" || settings.profile.coverLetter !== false,
    );
  const selectedAttachments = chooseAttachments(
    attachments.filter(
      ({ kind }) =>
        !(kind === "cv" && directCv) &&
        !(kind === "cover_letter" && packetFiles.includes("cover-letter.pdf")),
    ),
    documents,
  );
  const required = selectedAttachments.filter((item) => item.blocked);
  if (
    settings.profile.coverLetter === false &&
    required.some(({ kind }) => kind === "cover_letter")
  )
    return block(
      "This employer requires a cover letter. Finish the application in BrowserOS Neo.",
    );
  if (required.length)
    return block(
      "Import a matching PDF for the required attachment — " +
        required.map((item) => item.name).join(", "),
    );
  for (const attachment of selectedAttachments) {
    if (!attachment.id) continue;
    const original = documents.find((item) => item.id === attachment.id)!;
    await copyFile(
      join(root, "originals", original.id, original.filename),
      join(version, `attachment-${original.id.slice(0, 8)}.pdf`),
    );
  }
  const unmatched: ApplicationQuestion[] = [];
  for (const question of questions) {
    const label = question.key + " " + question.label;
    const field =
      expectedSalaryKey(label, job.opportunity) ??
      (/availability|start date|verfügbar|eintritt|startdatum/i.test(label)
        ? "availability"
        : undefined);
    const example =
      settings.answers.examples === "use" &&
      /example|beispiel/i.test(label) &&
      settings.profile.examples.length === 1
        ? settings.profile.examples[0]
        : "";
    answers[question.key] =
      (asksForHistoricalPay(label)
        ? settings.answers.extra[question.key]
        : answers[question.key]) ||
      applicantAnswer(question.label, facts) ||
      (field ? savedAnswers[field] : "") ||
      example;
    if (!field && !answers[question.key] && !/example|beispiel/i.test(label))
      unmatched.push(question);
  }
  const available = [...salaryKeys, "availability" as const].filter(
    (field) => savedAnswers[field]?.trim(),
  );
  const matches = await matchApplicationAnswers(
    store,
    settings,
    job.id,
    unmatched,
    available,
    runner,
    api,
  );
  unmatched.forEach(({ key }, index) => {
    const field = matches[index];
    if (field) answers[key] = savedAnswers[field as keyof typeof savedAnswers];
  });
  const missing = questions.filter(
    (question) => !answers[question.key]?.trim(),
  );
  await Promise.all([
    writeFile(join(folder, "posting.txt"), job.description),
    writeFile(join(folder, "source.txt"), job.sourceText),
    writeFile(
      join(folder, "prepared-answers.json"),
      JSON.stringify(answers, null, 2),
    ),
    writeFile(join(folder, "application-entry.txt"), route),
  ]);
  store.saveApplication({
    ...selection,
    route,
    questions: missing,
    preparedAnswers: answers,
    state: missing.length ? "needs-input" : "entry-point",
    details: missing.length
      ? "Answer the required questions before continuing."
      : "Application ready for the employer’s form.",
  });
}

export async function matchApplicationAnswers(
  store: Store,
  settings: Settings,
  jobId: number,
  questions: ApplicationQuestion[],
  available: string[],
  runner?: SessionRunner,
  api?: ModelApi,
): Promise<string[]> {
  if (
    questions.length &&
    available.length &&
    !subscriptionRoutePause(store, settings, "applying")
  ) {
    try {
      return await requestModel(
        store,
        { ...settings, models: settings.applyingModels },
        "Match application answers",
        jobId,
        applyingSkill +
          "\n" +
          JSON.stringify({
            categories: available,
            labels: questions.map(({ key, label }) => ({
              key: key.slice(0, 120),
              label: label.slice(0, 300),
            })),
          }),
        {
          type: "object",
          properties: {
            matches: {
              type: "array",
              items: { type: "string", enum: ["", ...available] },
            },
          },
          required: ["matches"],
          additionalProperties: false,
        },
        (value) => {
          const matches = (value as { matches?: unknown })?.matches;
          if (
            !Array.isArray(matches) ||
            matches.length !== questions.length ||
            !matches.every(
              (match) =>
                match === "" || available.some((field) => field === match),
            )
          ) {
            throw new Error("Invalid application answer matches.");
          }
          return (matches as string[]).map((match, index) =>
            salaryKeys.some((key) => key === match) &&
            asksForHistoricalPay(questions[index].key + " " + questions[index].label)
              ? ""
              : match,
          );
        },
        runner,
        undefined,
        { task: "applying", api },
      );
    } catch (error) {
      if (error instanceof ModelApiUnavailable) throw error;
      // Leave unmatched required fields for review when the model cannot help.
    }
  }
  return [];
}

export type PortalOutcome =
  | { state: "submitted"; reference: string; receipt: string }
  | { state: "uncertain" }
  | { state: "needs-input"; detail: string };
export interface PortalFixture {
  start: () => Promise<{
    mode: "guest" | "login" | "create";
    required: string[];
    passwordReset: boolean;
    verification: boolean;
    routeChanged: boolean;
  }>;
  verify: (code: string) => Promise<boolean>;
  submit: (answers: Record<string, string>) => Promise<PortalOutcome>;
}

export async function exercisePortal(
  portal: PortalFixture,
  input: {
    answers: Record<string, string>;
    code?: string;
    identity?: boolean;
    confirmedNewRoute?: boolean;
  },
  prior?: PortalOutcome,
): Promise<PortalOutcome> {
  if (prior && prior.state !== "needs-input") return prior;
  const entry = await portal.start();
  if (entry.routeChanged && !input.confirmedNewRoute)
    return { state: "needs-input", detail: "Review the changed route." };
  if (entry.passwordReset)
    return { state: "needs-input", detail: "Approve the password reset." };
  if (entry.mode !== "guest" && !input.identity)
    return { state: "needs-input", detail: "Choose an application identity." };
  const missing = entry.required.filter((key) => !input.answers[key]?.trim());
  if (missing.length)
    return { state: "needs-input", detail: "Answer " + missing.join(", ") };
  if (entry.verification && (!input.code || !(await portal.verify(input.code))))
    return {
      state: "needs-input",
      detail: "Provide the matched verification code.",
    };
  try {
    return await portal.submit(input.answers);
  } catch {
    return { state: "uncertain" };
  }
}
