import { access, copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { PDFDocument } from "pdf-lib";
import { documentKindFor } from "../shared/documents.js";
import type {
  Application,
  ApplicationQuestion,
  QueueItem,
  Settings,
} from "../shared/types.js";
import {
  chooseAttachments,
  dateInBerlin,
  formAnswers,
  matchApplicationAnswers,
  prepareApplication,
} from "./applications.js";
import { applicantAnswer, applicantFacts } from "./application-facts.js";
import {
  neoApplicationBrowser,
  type ApplicationBrowser,
  type PortalSnapshot,
  type PortalTab,
} from "./portal-browser.js";
import { folderName, now, type Store } from "./store.js";
import type { SessionRunner } from "./subscription.js";
import type { Transport } from "./sources.js";

type Checkpoint = {
  tab: PortalTab;
  answers: Record<string, string>;
  uploads: string[];
  started?: boolean;
  attemptedLogins?: string[];
  loginStatus?: "pending" | "signed-in";
};
type SiteLogin = { id: string; identity: string; password: string };

const uncertain =
  "Falcon could not verify the submission. Check the employer portal or wait for a receipt before trying again.";
const confirmation =
  /thank you for (?:applying|submitting your application)|(?:we(?: have|'ve) received|we received|successfully submitted) your application|your application (?:has been |was )?(?:successfully )?(?:submitted|received)|application (?:submitted|received) successfully|vielen dank für (?:ihre|deine) bewerbung|bewerbung (?:wurde )?erfolgreich (?:eingereicht|übermittelt|gesendet)|bewerbung ist (?:bei uns )?eingegangen/i;
const blocked =
  /\b(?:one[- ]time (?:code|password)|verification code|verify (?:that )?you are human|security code|bestätigungscode|sicherheitscode)\b/i;
const loginBlocked =
  /(?:complete|solve) (?:the )?(?:re)?captcha|captcha required|too many (?:login |sign[- ]in )?attempts|account (?:is )?locked|zu viele (?:anmelde)?versuche|konto (?:ist )?gesperrt/i;
const loginRejected =
  /(?:incorrect|invalid|wrong) (?:login|credentials|username|e-?mail|password)|(?:username|e-?mail|password|credentials) (?:is |are )?(?:incorrect|invalid|wrong)|account (?:was )?not found|(?:falsch|ungültig)(?:e[rns]?)? (?:anmeldedaten|benutzername|e-mail|passwort)|(?:anmeldedaten|benutzername|e-mail|passwort)[^.\n]{0,40}(?:falsch|ungültig)/i;
const submit =
  /^(?:(?:submit|send) (?:(?:my|your|the|this) )?application|(?:meine |ihre |deine )?bewerbung (?:abschicken|absenden|einreichen|senden)|absenden|absenden der bewerbung)$/i;
const next =
  /^(?:next(?: step)?|(?:save and )?continue|review(?: (?:your |my )?application)?|weiter|speichern und fortfahren|nächster schritt|zur übersicht|bewerbung überprüfen)$/i;
const start =
  /^(?:apply(?: now| for (?:this|the) (?:job|role|position))?|jetzt bewerben|bewerben)$/i;
const textTypes = new Set([
  "text",
  "email",
  "tel",
  "url",
  "number",
  "date",
  "textarea",
  "select-one",
]);
const normalize = (text: string) =>
  text.toLowerCase().replace(/[*:]/g, "").replace(/\s+/g, " ").trim();
const fileAt = async (path: string) =>
  access(path).then(
    () => path,
    () => null,
  );

function controls(snapshot: PortalSnapshot) {
  return snapshot.fields.map((field, index) => {
    const candidates = snapshot.refs.filter(
      ({ role, name }) =>
        [
          "textbox",
          "spinbutton",
          "combobox",
          "button",
          "checkbox",
          "radio",
          "searchbox",
        ].includes(role) &&
        [field.label, field.key].some(
          (label) => label && normalize(label) === normalize(name),
        ),
    );
    return {
      ...field,
      label: field.label || field.key || "Required field",
      ref: candidates.length === 1 ? candidates[0].ref : null,
      questionKey: `portal:${field.key || field.label || index}`,
    };
  });
}

function knownAnswer(
  field: ReturnType<typeof controls>[number],
  answers: Record<string, string>,
  contact: Record<string, string>,
) {
  const label = normalize(field.label);
  const autocomplete = field.autocomplete.split(/\s+/).at(-1) ?? "";
  const contactKeys: Record<string, string> = {
    "given-name": "firstName",
    "family-name": "lastName",
    name: "name",
    email: "email",
    "e-mail": "email",
    tel: "phone",
  };
  const exact = [
    [/^(?:first name|given name|vorname)$/, "firstName"],
    [/^(?:last name|family name|surname|nachname|familienname)$/, "lastName"],
    [/^(?:name|full name|vollständiger name)$/, "name"],
    [
      /^(?:e[ -]?mail(?: address| adresse)?|repeat email|confirm email)$/,
      "email",
    ],
    [
      /^(?:(?:mobile |telephone |contact )?phone(?: number)?|telefon(?:nummer)?|mobiltelefon)$/,
      "phone",
    ],
    [/^(?:linkedin(?: (?:profile|url))?)$/, "linkedin"],
    [/^(?:github(?: (?:profile|url))?)$/, "github"],
    [/^(?:portfolio(?: (?:url|link))?)$/, "portfolio"],
  ] as const;
  const key =
    contactKeys[autocomplete] ??
    (field.type === "email"
      ? "email"
      : field.type === "tel"
        ? "phone"
        : exact.find(([match]) => match.test(label))?.[1]);
  return (
    answers[field.questionKey] ||
    (Object.hasOwn(answers, field.key) ? answers[field.key] : "") ||
    (Object.hasOwn(answers, field.label) ? answers[field.label] : "") ||
    (key ? contact[key] : "") ||
    ""
  );
}

async function attachment(
  store: Store,
  root: string,
  version: string,
  label: string,
) {
  if (
    /single pdf|combined pdf|zusammengefasst|einer datei|complete application|vollständige bewerbung/i.test(
      label,
    )
  ) {
    const path = join(version, "application.pdf");
    if (!(await fileAt(path))) {
      const combined = await PDFDocument.create();
      for (const file of ["cv.pdf", "cover-letter.pdf"]) {
        const source = await fileAt(join(version, file));
        if (!source) return null;
        const pdf = await PDFDocument.load(await readFile(source));
        for (const page of await combined.copyPages(pdf, pdf.getPageIndices()))
          combined.addPage(page);
      }
      await writeFile(path, await combined.save());
    }
    return path;
  }
  if (/resume|résumé|lebenslauf|\bcv\b/i.test(label))
    return fileAt(join(version, "cv.pdf"));
  if (
    /cover letter|anschreiben|motivation letter|motivationsschreiben/i.test(
      label,
    )
  )
    return fileAt(join(version, "cover-letter.pdf"));
  const kind = documentKindFor(label);
  if (kind === "other") return null;
  const documents = store.documents();
  const [selected] = chooseAttachments(
    [{ name: label, kind, required: false }],
    documents,
  );
  const original =
    selected.id && documents.find(({ id }) => id === selected.id);
  if (!original) return null;
  const path = join(version, `attachment-${original.id.slice(0, 8)}.pdf`);
  await copyFile(join(root, "originals", original.id, original.filename), path);
  return path;
}

function button(snapshot: PortalSnapshot, labels: RegExp) {
  const matches = snapshot.refs.filter(
    ({ ref, role, name }) =>
      (role === "button" || role === "link") &&
      labels.test(name.trim()) &&
      !snapshot.text
        .split("\n")
        .some(
          (line) =>
            line.includes(`[ref=${ref}]`) &&
            /\[(?:disabled|unavailable)\]/.test(line),
        ),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function fingerprint(snapshot: PortalSnapshot) {
  return JSON.stringify([
    snapshot.url,
    snapshot.fields.map(({ key, label, type }) => [key, label, type]),
    snapshot.refs
      .filter(({ role }) => role === "button")
      .map(({ name }) => name),
  ]);
}

function credentialForm(page: PortalSnapshot) {
  const fields = controls(page);
  const passwords = fields.filter(({ type }) => type === "password");
  const password = passwords.length === 1 ? passwords[0] : null;
  const identity = fields.find(
    ({ type, label, autocomplete }) =>
      type === "email" ||
      /username|e.?mail|benutzername/i.test(label + " " + autocomplete),
  );
  const action = button(page, /^(?:sign in|log in|login|anmelden|einloggen)$/i);
  if (
    !action ||
    !identity?.ref ||
    !password?.ref ||
    identity.form !== password.form ||
    /new-password/i.test(password.autocomplete)
  )
    return null;
  return {
    password: password.ref,
    identity: identity.ref,
    action: action.ref,
  };
}

async function signIn(
  browser: ApplicationBrowser,
  tab: PortalTab,
  snapshot: PortalSnapshot,
  login: SiteLogin,
  recordAttempt: () => void,
) {
  const initial = credentialForm(snapshot);
  if (!initial) return snapshot;
  const origin = new URL(snapshot.url).origin;
  const formAtPortal = (page: PortalSnapshot) => {
    const url = new URL(page.url);
    return url.origin === origin &&
      !url.username &&
      !url.password &&
      !page.partial &&
      !blocked.test(page.text) &&
      !loginBlocked.test(page.text) &&
      page.formActions.every((action) => new URL(action).origin === origin)
      ? credentialForm(page)
      : null;
  };
  await browser.fill(tab, initial.identity, login.identity, false);
  const next = await browser.snapshot(tab);
  const form = formAtPortal(next);
  if (!form) return next;
  await browser.fill(tab, form.password, login.password, false);
  const filled = await browser.snapshot(tab);
  const ready = formAtPortal(filled);
  if (!ready) return filled;
  recordAttempt();
  await browser.click(tab, ready.action);
  let result = await browser.snapshot(tab);
  for (let check = 0; check < 5; check++) {
    if (!formAtPortal(result)) break;
    if (loginRejected.test(result.text) && result.text !== filled.text) break;
    await delay(500);
    result = await browser.snapshot(tab);
  }
  return result;
}

export function resumeApplication(store: Store, id: number) {
  const item = store.application(id);
  if (
    !item?.autoSubmit ||
    !item.draftId ||
    !["entry-point", "needs-input"].includes(item.state)
  )
    throw new Error("This application is not waiting to resume.");
  if (store.active("applying", id)) return;
  store.atomic(() => {
    store.saveApplication({
      ...item,
      state: "entry-point",
      questions: [],
      details: "Continuing in BrowserOS Neo.",
    });
    store.enqueue("applying", id, { draftId: item.draftId! });
  });
}

export async function runApplication(
  store: Store,
  root: string,
  task: QueueItem,
  settings: Settings,
  options: {
    transport?: Transport;
    runner?: SessionRunner;
    browser?: (resume?: PortalTab) => Promise<ApplicationBrowser>;
    logins?: (url: URL) => SiteLogin[];
  } = {},
) {
  if (store.application(task.jobId)?.state === "queued") {
    const waiting = await prepareApplication(
      store,
      root,
      task,
      settings,
      options.transport,
      options.runner,
    );
    if (waiting && "wait" in waiting) return waiting;
  }
  const item = store.application(task.jobId);
  if (item?.autoSubmit && item.state === "entry-point" && item.draftId)
    await fillAndSubmit(
      store,
      root,
      item,
      settings,
      options.browser ?? neoApplicationBrowser,
      options.runner,
      options.logins,
    );
}

async function fillAndSubmit(
  store: Store,
  root: string,
  item: Application,
  settings: Settings,
  open: (resume?: PortalTab) => Promise<ApplicationBrowser>,
  runner?: SessionRunner,
  savedLogins?: (url: URL) => SiteLogin[],
) {
  const job = store.job(item.jobId);
  const folder = join(root, "applications", folderName(job));
  const version = join(folder, `draft-${item.draftId}`);
  const browserKey = `application-browser:${item.jobId}`;
  const origin = new URL(item.route).origin;
  const prepared = { ...item.preparedAnswers };
  const saved = formAnswers(settings.answers, job.opportunity);
  const profile = settings.profile;
  const facts = applicantFacts(profile, job, dateInBerlin());
  const resume = profile.approved[profile.originalLanguage]
    ? profile.masters[profile.originalLanguage]
    : undefined;
  const contact = {
    firstName: resume?.firstName ?? "",
    lastName: resume?.lastName ?? "",
    name: [resume?.firstName, resume?.lastName].filter(Boolean).join(" "),
    email: resume?.email ?? "",
    phone: resume?.phone ?? "",
    linkedin:
      resume?.links.find(({ url }) =>
        /https?:\/\/(?:www\.)?linkedin\.com\//i.test(url),
      )?.url ?? "",
    github:
      resume?.links.find(({ url }) =>
        /https?:\/\/(?:www\.)?github\.com\//i.test(url),
      )?.url ?? "",
    portfolio:
      resume?.links.find(({ label }) => /portfolio|website/i.test(label))
        ?.url ?? "",
  };
  const answerFor = (field: ReturnType<typeof controls>[number]) =>
    knownAnswer(field, prepared, contact) ||
    applicantAnswer(field.label, facts);
  const current = () => store.application(item.jobId);
  const pause = (details: string, questions: ApplicationQuestion[] = []) => {
    const application = current();
    if (application?.state === "entry-point")
      store.saveApplication({
        ...application,
        state: "needs-input",
        details,
        questions,
        preparedAnswers: prepared,
      });
  };
  let submitting = false;
  try {
    let progress = store.get<Checkpoint | null>(browserKey, null);
    const browser = await open(progress?.tab);
    if (!progress) {
      progress = {
        tab: await browser.open(item.route),
        answers: {},
        uploads: [],
      };
      store.set(browserKey, progress);
    }
    const { tab } = progress;
    const attempted = new Set<string>();
    const pages = new Set<string>();
    const matched = new Map<string, string>();
    let snapshot = await browser.snapshot(tab);
    for (let turn = 0; turn < 80; turn++) {
      if (current()?.state !== "entry-point") return;
      if (
        new URL(snapshot.url).origin !== origin ||
        snapshot.formActions.some((action) => new URL(action).origin !== origin)
      ) {
        pause(
          "The portal changed to a different website. Check the destination and continue in BrowserOS Neo.",
        );
        return;
      }
      if (snapshot.partial || blocked.test(snapshot.text)) {
        pause(
          "Complete the portal’s sign-in, verification, or blocked step in BrowserOS Neo, then resume.",
        );
        return;
      }
      if (snapshot.fields.some((field) => field.type === "password")) {
        const url = new URL(snapshot.url);
        if (loginBlocked.test(snapshot.text)) {
          pause(
            "Complete the portal’s sign-in or verification in BrowserOS Neo, then resume.",
          );
          return;
        }
        if (
          progress.loginStatus === "pending" &&
          !loginRejected.test(snapshot.text)
        ) {
          pause(
            "Falcon could not confirm the sign-in. Check the portal in BrowserOS Neo, then resume.",
          );
          return;
        }
        const login =
          progress.loginStatus !== "signed-in" &&
          url.protocol === "https:" &&
          !url.username &&
          !url.password &&
          credentialForm(snapshot) &&
          savedLogins?.(url).find(
            ({ id }) => !progress.attemptedLogins?.includes(id),
          );
        if (login) {
          snapshot = await signIn(browser, tab, snapshot, login, () => {
            (progress.attemptedLogins ??= []).push(login.id);
            progress.loginStatus = "pending";
            store.set(browserKey, progress);
          });
          continue;
        }
        pause(
          progress.attemptedLogins?.length && loginRejected.test(snapshot.text)
            ? "The portal rejected your saved logins. Sign in in BrowserOS Neo or add another login in Connections and resume."
            : "Sign in to the employer’s portal in BrowserOS Neo, then resume.",
        );
        return;
      }
      if (progress.loginStatus === "pending") {
        progress.loginStatus = "signed-in";
        store.set(browserKey, progress);
      }
      const fingerprintBefore = fingerprint(snapshot);
      const fields = controls(snapshot);
      const hasApplicationForm =
        fields.length > 0 &&
        (progress.started ||
          fields.some((field) => field.type === "file") ||
          !!button(snapshot, submit) ||
          /application|bewerbung|apply/i.test(snapshot.text.slice(0, 2000)));
      if (fields.length && !hasApplicationForm) {
        pause(
          "Falcon could not identify the application form. Open the correct form in BrowserOS Neo, then resume.",
        );
        return;
      }
      if (hasApplicationForm && !progress.started) {
        progress.started = true;
        store.set(browserKey, progress);
      }

      const upload = fields.find(
        (field) =>
          field.type === "file" &&
          field.ref &&
          !field.filled &&
          !attempted.has(fingerprintBefore + field.questionKey),
      );
      if (upload?.ref) {
        attempted.add(fingerprintBefore + upload.questionKey);
        const file = await attachment(store, root, version, upload.label);
        if (file) {
          await browser.upload(tab, upload.ref, file);
          const updated = await browser.snapshot(tab);
          if (
            controls(updated).some(
              (field) =>
                field.questionKey === upload.questionKey && field.filled,
            )
          ) {
            progress.uploads.push(file.slice(version.length + 1));
            store.set(browserKey, progress);
          }
          snapshot = updated;
          continue;
        }
      }

      const editable = fields.filter(
        (field) =>
          field.ref &&
          textTypes.has(field.type) &&
          (!field.filled || field.invalid) &&
          !blocked.test(field.label),
      );
      const unknown = editable.filter(
        (field) =>
          field.required &&
          !answerFor(field) &&
          !matched.has(fingerprintBefore + field.questionKey),
      );
      if (unknown.length) {
        const results = await matchApplicationAnswers(
          store,
          settings,
          job.id,
          unknown.map((field) => ({
            key: field.questionKey,
            label: field.label,
          })),
          Object.keys(saved).filter((key) =>
            saved[key as keyof typeof saved]?.trim(),
          ),
          runner,
        );
        unknown.forEach((field, index) =>
          matched.set(
            fingerprintBefore + field.questionKey,
            results[index] ? saved[results[index] as keyof typeof saved] : "",
          ),
        );
      }
      const entry = editable.flatMap((field) => {
        const value =
          answerFor(field) ||
          matched.get(fingerprintBefore + field.questionKey);
        const answer =
          field.type === "select-one" && value
            ? field.options.find((option) =>
                [option.value, option.label].some(
                  (label) =>
                    normalize(label) === normalize(value) ||
                    (normalize(value) === "yes" && normalize(label) === "ja"),
                ),
              )?.value
            : value;
        return answer && !attempted.has(fingerprintBefore + field.questionKey)
          ? [{ field, answer }]
          : [];
      })[0];
      if (entry?.field.ref) {
        const { field, answer } = entry;
        attempted.add(fingerprintBefore + field.questionKey);
        await browser.fill(
          tab,
          entry.field.ref,
          answer,
          field.type === "select-one",
        );
        snapshot = await browser.snapshot(tab);
        if (
          controls(snapshot).some(
            (updated) =>
              updated.questionKey === field.questionKey &&
              updated.filled &&
              !updated.invalid,
          )
        ) {
          progress.answers[field.label] = answer;
          store.set(browserKey, progress);
        }
        continue;
      }

      const missing = fields.filter(
        (field) =>
          (field.type !== "radio" && field.required && !field.filled) ||
          field.invalid,
      );
      if (missing.length) {
        const questions = missing
          .filter(
            (field) =>
              field.ref &&
              textTypes.has(field.type) &&
              !field.filled &&
              !attempted.has(fingerprintBefore + field.questionKey) &&
              !answerFor(field),
          )
          .map((field) => ({ key: field.questionKey, label: field.label }));
        pause(
          questions.length
            ? "Answer the remaining questions so Falcon can continue."
            : `Complete the required fields in BrowserOS Neo, then resume. ${missing
                .map(({ label }) => label)
                .join(", ")
                .slice(0, 400)}`,
          questions,
        );
        return;
      }

      const final =
        button(snapshot, submit) ??
        (progress.started
          ? button(snapshot, /^(?:submit|apply|abschicken|bewerben)$/i)
          : undefined);
      const advance =
        button(snapshot, next) ??
        (!fields.length && !progress.started
          ? button(snapshot, start)
          : undefined);
      const action = final ?? advance;
      if (
        !action ||
        pages.has(fingerprintBefore) ||
        pages.size >= 15 ||
        confirmation.test(snapshot.text)
      ) {
        pause(
          "Falcon could not identify another application step. Check the form in BrowserOS Neo, then resume.",
        );
        return;
      }
      pages.add(fingerprintBefore);
      // The employer can process a click even if the browser disconnects.
      // Persist the pending outcome before clicking, including on review steps.
      const application = current();
      if (application?.state !== "entry-point") return;
      submitting = true;
      store.saveApplication({
        ...application,
        state: "uncertain",
        details: uncertain,
      });
      await browser.click(tab, action.ref);
      snapshot = await browser.snapshot(tab);
      const sameOrigin = new URL(snapshot.url).origin === origin;
      const receiptText =
        sameOrigin && (final || confirmation.test(snapshot.text))
          ? await browser.receipt?.(tab).catch(() => "")
          : "";
      const observed = receiptText || snapshot.text;
      const latest = current();
      if (latest?.state !== "uncertain") return;
      if (
        sameOrigin &&
        (confirmation.test(snapshot.text) || confirmation.test(observed))
      ) {
        const reference =
          /(?:application (?:reference|id)|bewerbungsnummer|referenznummer)[\s*]*[:#][\s*]*([\w-]{3,60})/i.exec(
            observed,
          )?.[1] ?? null;
        const submittedAt = now();
        store.saveApplication({
          ...latest,
          state: "submitted",
          submittedAt,
          reference,
          questions: [],
          details: "The employer portal confirmed the application.",
        });
        const receipt = observed
          .split("\n")
          .filter(
            (line) =>
              confirmation.test(line) ||
              (reference && line.includes(reference)),
          )
          .join("\n");
        await Promise.all([
          writeFile(
            join(folder, "submission-record.json"),
            JSON.stringify(
              {
                submittedAt,
                reference,
                route: snapshot.url,
                draftId: item.draftId,
                actualAnswers: progress.answers,
                uploadedFiles: progress.uploads,
              },
              null,
              2,
            ),
          ),
          writeFile(join(folder, "receipt-portal.txt"), receipt),
        ]);
        store.run("DELETE FROM kv WHERE key=?", browserKey);
        return;
      }
      if (final || fingerprint(snapshot) === fingerprintBefore || !sameOrigin)
        return;
      submitting = false;
      store.saveApplication({
        ...latest,
        state: "entry-point",
        details: "Continuing the employer’s form.",
      });
    }
    pause(
      "Falcon reached the limit for this form. Check the current page in BrowserOS Neo, then resume.",
    );
  } catch (error) {
    if (!submitting) {
      pause(
        error instanceof Error
          ? error.message
          : "Open BrowserOS Neo and resume the application.",
      );
    } else if (store.application(item.jobId)?.state === "submitted") {
      store.event(
        "The application was confirmed, but Falcon could not save its local receipt.",
        true,
      );
    }
  }
}
