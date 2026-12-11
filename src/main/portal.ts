import { access, copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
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
  applicationVersion,
  asksForHistoricalPay,
  dateInBerlin,
  expectedSalaryKey,
  formAnswers,
  hasPreparedApplicationFiles,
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
import {
  availablePortalLogins,
  holdPortalSignIn,
  pausePortalSignIns,
  portalAccount,
  portalLoginScope,
  portalSignInsPaused,
  rememberPortalLogin,
  savePortalAccount,
  securePortalUrl,
} from "./portal-logins.js";
import { folderName, now, type Store } from "./store.js";
import type { SessionRunner } from "./subscription.js";
import { ModelApiUnavailable, type ModelApi } from "./model-api.js";
import type { Transport } from "./sources.js";

type Checkpoint = {
  tab: PortalTab;
  answers: Record<string, string>;
  uploads: string[];
  started?: boolean;
  attemptedLogins?: string[];
  pendingLogin?: { id: string; url?: string; registration?: true };
  registrationOpened?: true;
  registrationReturn?: string;
  verifiedLogin?: true;
  refreshLogin?: true;
  /** Older checkpoints recorded a redirect as a successful login. */
  loginStatus?: "pending" | "signed-in";
};
type SiteLogin = { id: string; identity: string; password: string };
type RegistrationName = { firstName: string; lastName: string; name: string };

const uncertain =
  "Falcon could not verify the submission. Check the employer portal or wait for a receipt before trying again.";
const confirmation =
  /thank you for (?:applying|submitting your application)|(?:we(?: have|'ve) received|we received|successfully submitted) your application|your application (?:has been |was )?(?:successfully )?(?:submitted|received)|application (?:submitted|received) successfully|vielen dank für (?:ihre|deine) bewerbung|bewerbung (?:wurde )?erfolgreich (?:eingereicht|übermittelt|gesendet)|bewerbung ist (?:bei uns )?eingegangen/i;
const blocked =
  /\b(?:one[- ]time (?:code|password)|verification code|verify (?:that )?you are human|security code|bestätigungscode|sicherheitscode)\b/i;
const loginBlocked =
  /(?:complete|solve) (?:the )?(?:re)?captcha|captcha required|too many (?:login |sign[- ]in )?attempts|account (?:is )?locked|zu viele (?:anmelde)?versuche|konto (?:ist )?gesperrt/i;
const loginRejected =
  /(?:incorrect|invalid|wrong) (?:login|credentials|username|e-?mail|password)|(?:username|e-?mail|password|credentials) (?:is |are )?(?:incorrect|invalid|wrong)|(?:account|konto) (?:was |wurde )?(?:not found|nicht gefunden)|(?:falsch|ungültig)(?:e[rns]?)? (?:anmeldedaten|benutzername|e-mail|passwort)|(?:anmeldedaten|benutzername|e-mail|passwort)[^.\n]{0,40}(?:falsch|ungültig)/i;
const registrationRoute =
  /(?:^|\/)(?:register|sign[-_]?up|registration|create[-_]?account|registrierung|registrieren)(?:[/.]|$)/i;
const registrationLabel =
  /^(?:sign up|register|registration|create (?:(?:a|an|your) )?(?:(?:new|candidate|applicant) )?account|registrierung|registrieren|(?:benutzerkonto|bewerberkonto|konto) erstellen)[.!]?$/i;
const registrationComplete =
  /(?:account|konto)[^.\n]{0,70}(?:already exists|existiert bereits)|(?:e-?mail|username|benutzername)[^.\n]{0,40}(?:already (?:in use|registered|taken)|bereits (?:vergeben|registriert))|(?:account (?:has been |was )?(?:successfully )?created|registration (?:is )?(?:complete|successful)|konto (?:wurde )?erstellt|registrierung erfolgreich)/i;
const registrationVerification =
  /verify (?:your )?e-?mail|check your (?:e-?mail|inbox)|verification e-?mail|activation link|e-mail(?:-adresse)? bestätigen|aktivierungslink/i;
const signInLabel = /^(?:sign in|log in|login|anmelden|einloggen)$/i;
const signedInControl =
  /^(?:sign out|log out|logout|abmelden|ausloggen)(?:\s.*)?$|^(?:signed in as|angemeldet als)\s+\S/i;
const maxSavedLoginAttempts = 3;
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
  originalCv: boolean,
  coverLetterAllowed: boolean,
) {
  const cvRequested = /resume|résumé|lebenslauf|\bcv\b/i.test(label);
  if (
    /single pdf|combined pdf|zusammengefasst|einer datei|complete application|vollständige bewerbung/i.test(
      label,
    )
  ) {
    const letter = coverLetterAllowed
      ? await fileAt(join(version, "cover-letter.pdf"))
      : null;
    if (!letter) {
      return cvRequested &&
        !/cover letter|anschreiben|certificat|zeugnis|complete application|vollständige bewerbung/i.test(
          label,
        )
        ? fileAt(join(version, "cv.pdf"))
        : null;
    }
    const path = join(version, "application.pdf");
    if (!(await fileAt(path))) {
      const combined = await PDFDocument.create();
      const cv = await fileAt(join(version, "cv.pdf"));
      if (!cv) return null;
      for (const source of [cv, letter]) {
        const pdf = await PDFDocument.load(await readFile(source));
        for (const page of await combined.copyPages(pdf, pdf.getPageIndices()))
          combined.addPage(page);
      }
      await writeFile(path, await combined.save());
    }
    return path;
  }
  if (cvRequested) return fileAt(join(version, "cv.pdf"));
  if (
    /cover letter|anschreiben|motivation letter|motivationsschreiben/i.test(
      label,
    )
  ) {
    if (!coverLetterAllowed) return null;
    const coverLetter = await fileAt(join(version, "cover-letter.pdf"));
    if (coverLetter || !originalCv) return coverLetter;
  }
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
  const action = button(page, signInLabel);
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

function registrationPage(page: PortalSnapshot) {
  return (
    registrationRoute.test(new URL(page.url).pathname) ||
    (!credentialForm(page) &&
      (page.refs.some(
        ({ role, name }) =>
          (role === "heading" ||
            (role === "button" && page.fields.length > 0)) &&
          registrationLabel.test(name.trim()),
      ) ||
        page.formActions.some((url) =>
          registrationRoute.test(new URL(url).pathname),
        )))
  );
}

function showsSignedInAccount(page: PortalSnapshot) {
  return (
    !credentialForm(page) &&
    page.refs.some(
      ({ role, name }) =>
        ["button", "link", "menuitem"].includes(role) &&
        signedInControl.test(name.trim()),
    )
  );
}

function belongsToPortal(page: PortalSnapshot, origin: string) {
  const url = new URL(page.url);
  return (
    url.origin === origin &&
    !url.username &&
    !url.password &&
    page.formActions.every((action) => {
      const target = new URL(action);
      return target.origin === origin && !target.username && !target.password;
    })
  );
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
  const formAtPortal = (page: PortalSnapshot) =>
    belongsToPortal(page, origin) &&
    !page.partial &&
    !blocked.test(page.text) &&
    !loginBlocked.test(page.text) &&
    !registrationPage(page)
      ? credentialForm(page)
      : null;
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
  return browser.snapshot(tab);
}

function registrationFields(
  page: PortalSnapshot,
  login: SiteLogin,
  name: RegistrationName,
) {
  const fields = controls(page);
  const passwords = fields.filter(({ type }) => type === "password");
  if (!passwords.length || passwords.length > 2) return null;
  const group = fields.filter(({ form }) => form === passwords[0].form);
  if (passwords.some((field) => !group.includes(field))) return null;
  const values = group.map((field) => {
    const label = normalize(field.label + " " + field.key);
    const autocomplete = field.autocomplete;
    let value = "";
    if (field.type === "password") value = login.password;
    else if (["text", "email"].includes(field.type)) {
      if (
        field.type === "email" ||
        /e.?mail|username|benutzername/i.test(label + " " + autocomplete)
      )
        value = login.identity;
      else if (
        /given-name|first.?name|vorname/i.test(label + " " + autocomplete)
      )
        value = name.firstName;
      else if (
        /family-name|last.?name|nachname/i.test(label + " " + autocomplete)
      )
        value = name.lastName;
      else if (
        /^full name\b|^vollständiger name\b/i.test(label) ||
        autocomplete === "name"
      )
        value = name.name;
    }
    return { field, value };
  });
  if (
    !values.some(
      ({ field, value }) =>
        field.type !== "password" && value === login.identity,
    )
  )
    return null;
  return values;
}

async function registerAccount(
  browser: ApplicationBrowser,
  tab: PortalTab,
  snapshot: PortalSnapshot,
  login: SiteLogin,
  name: RegistrationName,
  recordAttempt: () => void,
) {
  const origin = new URL(snapshot.url).origin;
  const readFields = (page: PortalSnapshot) =>
    belongsToPortal(page, origin) &&
    !page.partial &&
    !blocked.test(page.text) &&
    !loginBlocked.test(page.text) &&
    registrationPage(page)
      ? registrationFields(page, login, name)
      : null;
  const initial = readFields(snapshot);
  if (
    !initial ||
    initial.some(
      ({ field, value }) =>
        field.required && !field.filled && (!value || !field.ref),
    )
  )
    return snapshot;
  for (const { field, value } of initial) {
    if (!value) continue;
    const ref = readFields(snapshot)?.find(
      (entry) => entry.field.questionKey === field.questionKey,
    )?.field.ref;
    if (!ref) return snapshot;
    await browser.fill(tab, ref, value, false);
    snapshot = await browser.snapshot(tab);
  }
  const ready = readFields(snapshot);
  const action = button(snapshot, registrationLabel);
  if (
    !ready ||
    action?.role !== "button" ||
    ready.some(
      ({ field }) => field.invalid || (field.required && !field.filled),
    )
  )
    return snapshot;
  recordAttempt();
  await browser.click(tab, action.ref);
  return browser.snapshot(tab);
}

export function resumeApplication(store: Store, id: number) {
  const item = store.application(id);
  if (
    !item?.autoSubmit ||
    (!item.draftId && !item.originalCvId && !item.approvedCv) ||
    !["entry-point", "needs-input"].includes(item.state)
  )
    throw new Error("This application is not waiting to resume.");
  if (store.active("applying", id)) return;
  const prepared = hasPreparedApplicationFiles(item);
  store.atomic(() => {
    store.saveApplication({
      ...item,
      state: prepared ? "entry-point" : "queued",
      questions: [],
      details: prepared
        ? "Continuing in BrowserOS Neo."
        : item.approvedCv
          ? "Preparing the application with your approved CV."
          : "Preparing the application with your original CV.",
    });
    store.enqueue("applying", id, { draftId: item.draftId ?? undefined });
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
    modelApi?: ModelApi;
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
      options.modelApi,
    );
    if (waiting && "wait" in waiting) return waiting;
  }
  const item = store.application(task.jobId);
  if (
    item?.autoSubmit &&
    item.state === "entry-point" &&
    hasPreparedApplicationFiles(item)
  )
    return fillAndSubmit(
      store,
      root,
      item,
      settings,
      options.browser ?? neoApplicationBrowser,
      options.runner,
      options.logins,
      options.modelApi,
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
  api?: ModelApi,
) {
  const job = store.job(item.jobId);
  const folder = join(root, "applications", folderName(job));
  const version = join(folder, applicationVersion(item)!);
  const browserKey = `application-browser:${item.jobId}`;
  const route = new URL(item.route);
  const origin = route.origin;
  const portal = portalLoginScope(route, job.company);
  const prepared = { ...item.preparedAnswers };
  const saved = formAnswers(settings.answers, job.opportunity, undefined, job.description);
  for (const key of ["hourlySalary", "annualSalary"] as const) {
    if (prepared[key]) saved[key] = prepared[key];
  }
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
  const answerFor = (field: ReturnType<typeof controls>[number]) => {
    if (asksForHistoricalPay(field.label))
      return prepared[field.questionKey] ||
        settings.answers.extra[field.key] || settings.answers.extra[field.label] || "";
    const salaryKey = expectedSalaryKey(field.label, job.opportunity);
    return (
      knownAnswer(field, prepared, contact) ||
      applicantAnswer(field.label, facts) ||
      (salaryKey ? saved[salaryKey] : "")
    );
  };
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
  let releaseSignIn: (() => void) | null = null;
  let submittedLogin: string | undefined;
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
    if (progress.loginStatus) {
      const id = progress.attemptedLogins?.at(-1);
      if (id && !progress.pendingLogin && !progress.verifiedLogin)
        progress.pendingLogin = { id };
      delete progress.loginStatus;
      store.set(browserKey, progress);
    }
    const attempted = new Set<string>();
    const pages = new Set<string>();
    const matched = new Map<string, string>();
    let snapshot = await browser.snapshot(tab);
    for (let turn = 0; turn < 80; turn++) {
      if (current()?.state !== "entry-point") return;
      if (!belongsToPortal(snapshot, origin)) {
        pause(
          "The portal changed to a different website. Check the destination and continue in BrowserOS Neo.",
        );
        return;
      }
      if (snapshot.partial || blocked.test(snapshot.text)) {
        if (
          progress.pendingLogin &&
          submittedLogin === progress.pendingLogin.id
        )
          pausePortalSignIns(store, origin);
        pause(
          "Complete the portal’s sign-in, verification, or blocked step in BrowserOS Neo, then resume.",
        );
        return;
      }
      const registration = registrationPage(snapshot);
      const form = credentialForm(snapshot);
      const signedIn = !registration && showsSignedInAccount(snapshot);
      if (progress.pendingLogin) {
        const pending = progress.pendingLogin;
        if (
          loginBlocked.test(snapshot.text) ||
          (pending.registration && registrationVerification.test(snapshot.text))
        ) {
          if (submittedLogin === pending.id) pausePortalSignIns(store, origin);
          pause(
            "Complete the portal’s sign-in or verification in BrowserOS Neo, then resume.",
          );
          return;
        }
        if (signedIn) {
          progress.verifiedLogin = true;
          delete progress.pendingLogin;
          store.atomic(() => {
            if (submittedLogin === pending.id)
              rememberPortalLogin(store, portal, pending.id, "accepted");
            else if (pending.registration)
              savePortalAccount(store, portal, null, "verified");
            store.set(browserKey, progress);
          });
          releaseSignIn?.();
          releaseSignIn = null;
          if (
            pending.registration &&
            snapshot.url !== route.href &&
            !snapshot.fields.length &&
            !button(snapshot, start) &&
            !button(snapshot, next)
          ) {
            await browser.navigate(tab, route.href);
            snapshot = await browser.snapshot(tab);
            continue;
          }
        } else if (pending.registration) {
          if (!registrationComplete.test(snapshot.text)) {
            pause(
              "Falcon could not confirm the registration. Check the portal in BrowserOS Neo, then resume.",
            );
            return;
          }
          delete progress.pendingLogin;
          store.atomic(() => {
            savePortalAccount(store, portal, pending.id, "sign-in");
            store.set(browserKey, progress);
          });
          if (registration || !form) {
            const signInPage = pending.url ? new URL(pending.url) : null;
            const signIn = button(snapshot, signInLabel);
            if (
              signInPage &&
              securePortalUrl(signInPage) &&
              signInPage.origin === origin
            )
              await browser.navigate(tab, signInPage.href);
            else if (signIn) await browser.click(tab, signIn.ref);
            else {
              pause(
                "Open the portal’s sign-in page in BrowserOS Neo, then resume.",
              );
              return;
            }
            snapshot = await browser.snapshot(tab);
            continue;
          }
        } else if (registration || loginRejected.test(snapshot.text)) {
          delete progress.pendingLogin;
          store.atomic(() => {
            if (submittedLogin === pending.id)
              rememberPortalLogin(store, portal, pending.id, "rejected");
            store.set(browserKey, progress);
          });
          if (registration || !form) {
            const signInPage = pending.url ? new URL(pending.url) : null;
            if (
              !signInPage ||
              !securePortalUrl(signInPage) ||
              signInPage.origin !== origin
            ) {
              pause(
                "Return to the portal’s sign-in page in BrowserOS Neo, then resume.",
              );
              return;
            }
            await browser.navigate(tab, signInPage.href);
            snapshot = await browser.snapshot(tab);
            continue;
          }
        } else {
          pause(
            "Falcon could not confirm the sign-in. Check the portal in BrowserOS Neo, then resume.",
          );
          return;
        }
      }
      if (signedIn && portal && !progress.verifiedLogin) {
        progress.verifiedLogin = true;
        store.atomic(() => {
          if (portalAccount(store, portal)?.state !== "verified")
            savePortalAccount(store, portal, null, "verified");
          store.set(browserKey, progress);
        });
      }
      const signUp = button(snapshot, registrationLabel);
      if (
        registration ||
        snapshot.fields.some((field) => field.type === "password") ||
        (!snapshot.fields.length &&
          signUp &&
          button(snapshot, signInLabel) &&
          !button(snapshot, start))
      ) {
        const url = new URL(snapshot.url);
        if (
          !securePortalUrl(url) ||
          loginBlocked.test(snapshot.text) ||
          progress.verifiedLogin ||
          portalSignInsPaused(store, origin)
        ) {
          pause("Complete the portal’s sign-in in BrowserOS Neo, then resume.");
          return;
        }
        releaseSignIn ??= holdPortalSignIn(store, origin);
        if (!releaseSignIn) {
          progress.refreshLogin = true;
          store.set(browserKey, progress);
          return {
            wait: "Another application is signing in to this employer portal.",
          };
        }
        if (progress.refreshLogin) {
          delete progress.refreshLogin;
          store.set(browserKey, progress);
          await browser.navigate(tab, item.route);
          snapshot = await browser.snapshot(tab);
          continue;
        }
        const tried = (progress.attemptedLogins ??= []);
        const logins = savedLogins?.(url) ?? [];
        const account = portalAccount(store, portal);
        if (!account && portal && logins[0]) {
          if (registration) {
            const first = logins[0];
            try {
              snapshot = await registerAccount(
                browser,
                tab,
                snapshot,
                first,
                contact,
                () => {
                  submittedLogin = first.id;
                  progress.pendingLogin = {
                    id: first.id,
                    url: progress.registrationReturn,
                    registration: true,
                  };
                  store.atomic(() => {
                    savePortalAccount(store, portal, first.id, "registering");
                    store.set(browserKey, progress);
                  });
                },
              );
            } catch {
              pause(
                "Falcon could not complete registration. Check the portal in BrowserOS Neo, then resume.",
              );
              return;
            }
            if (progress.pendingLogin) continue;
          } else if (signUp && !progress.registrationOpened) {
            progress.registrationOpened = true;
            if (form) progress.registrationReturn = url.href;
            store.set(browserKey, progress);
            await browser.click(tab, signUp.ref);
            snapshot = await browser.snapshot(tab);
            continue;
          }
          pause("Complete registration in BrowserOS Neo, then resume.");
          return;
        }
        if (account?.state === "registering") {
          pause(
            "Registration is awaiting confirmation. Finish it in BrowserOS Neo, then resume.",
          );
          return;
        }
        if (registration || !form || !account) {
          pause(
            "Complete the portal’s account step in BrowserOS Neo, then resume.",
          );
          return;
        }
        const eligible =
          account.state === "sign-in"
            ? logins.filter(({ id }) => id === account.id)
            : logins;
        const login =
          tried.length < maxSavedLoginAttempts
            ? availablePortalLogins(store, portal, eligible).find(
                ({ id }) => !tried.includes(id),
              )
            : undefined;
        if (login) {
          try {
            snapshot = await signIn(browser, tab, snapshot, login, () => {
              submittedLogin = login.id;
              tried.push(login.id);
              progress.pendingLogin = { id: login.id, url: url.href };
              store.atomic(() => {
                rememberPortalLogin(store, portal, login.id, "pending");
                store.set(browserKey, progress);
              });
            });
          } catch {
            pause(
              "Falcon could not complete sign-in. Check the portal in BrowserOS Neo, then resume.",
            );
            return;
          }
          if (progress.pendingLogin || !credentialForm(snapshot)) continue;
          pause(
            "The sign-in form changed. Check the portal in BrowserOS Neo, then resume.",
          );
          return;
        }
        pause(
          logins.length
            ? "Falcon could not sign in with the available saved logins. Sign in in BrowserOS Neo, then resume."
            : "Sign in to the employer’s portal in BrowserOS Neo, then resume.",
        );
        return;
      }
      releaseSignIn?.();
      releaseSignIn = null;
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
        const file = await attachment(
          store,
          root,
          version,
          upload.label,
          !!(item.originalCvId || item.approvedCv),
          settings.profile.coverLetter !== false,
        );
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
          api,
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
                originalCvId: item.originalCvId,
                approvedCv: item.approvedCv,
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
      if (error instanceof ModelApiUnavailable) throw error;
      pause(
        error instanceof Error
          ? error.message
          : "Open BrowserOS Neo and resume the application.",
      );
    } else if (store.application(item.jobId)?.state === "submitted") {
      store.event(
        "The employer confirmed the application. Falcon could not save the receipt.",
        true,
      );
    }
  } finally {
    releaseSignIn?.();
  }
}
