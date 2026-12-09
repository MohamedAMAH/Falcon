import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { PDFDocument } from "pdf-lib";
import type { Language, Resume } from "../shared/types.js";
import { translateLatexSkill } from "./skills/cv-layout.js";
import { requestModel, type SessionRunner } from "./subscription.js";
import type { ModelApi } from "./model-api.js";
import { compileTex, texCompiler } from "./tectonic.js";
import type { Store } from "./store.js";

export function validateCvTex(source: string) {
  if (
    source.length > 200_000 ||
    !/\\documentclass\b/.test(source) ||
    !/\\begin\s*\{document\}/.test(source) ||
    !/\\end\s*\{document\}/.test(source)
  )
    throw new Error("Choose a self-contained .tex document of 200 KB or less.");
  // User and model sources must be self-contained. The compiler also runs in untrusted mode.
  if (
    /\^\^|\\(?:input|include|includegraphics|openin|openout|read|readline|write|special|csname|catcode|scantokens|directlua|bibliography|usefont|newread|newwrite|InputIfFileExists|verbatiminput|lstinputlisting)\b/i.test(
      source,
    ) ||
    /\\(?:documentclass|usepackage|RequirePackage|LoadClass)\s*(?:\[[^\]]*\]\s*)?\{[^}]*[/\\:]/i.test(
      source,
    )
  )
    throw new Error(
      "Use a .tex file with standard packages and no external files or commands.",
    );
}

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["tex"],
  properties: { tex: { type: "string" } },
};
const cvLocation = (root: string, id: string) => join(root, "cv-layouts", id);

export function readCvLayoutPdf(root: string, id: string, language: Language) {
  return readFile(join(cvLocation(root, id), `${language}.pdf`));
}

export function readCvLayoutSource(
  root: string,
  id: string,
  language: Language,
) {
  return readFile(join(cvLocation(root, id), `${language}.tex`), "utf8");
}

export async function rewriteCvTex(
  store: Store,
  settings: Parameters<typeof requestModel>[1],
  task: string,
  jobId: number | null,
  instruction: string,
  source: string,
  resume: Omit<Resume, "layout"> & { profile?: string },
  runner?: SessionRunner,
  api?: ModelApi,
) {
  const { tex } = await requestModel(
    store,
    settings,
    task,
    jobId,
    `${instruction}\n<source>\n${source}\n</source>\n<cv_content>\n${JSON.stringify(resume)}\n</cv_content>`,
    schema,
    (value) => {
      const result = value as { tex?: unknown } | null;
      if (typeof result?.tex !== "string")
        throw new Error("The CV did not include LaTeX source.");
      validateCvTex(result.tex);
      return { tex: result.tex };
    },
    runner,
    undefined,
    { task: jobId === null ? "cv" : "tailoring", api },
  );
  return tex;
}

export async function buildCvLayout(
  store: Store,
  root: string,
  uploaded: { filename: string; source: string; pdf: Buffer },
  runner?: SessionRunner,
  onRender?: () => void,
  api?: ModelApi,
) {
  const settings = store.settings();
  const { source, originalLanguage, masters } = settings.profile;
  const other: Language = originalLanguage === "en" ? "de" : "en";
  const translated = masters[other];
  if (!source || !translated)
    throw new Error(
      "Analyze the CV and prepare both languages before rendering.",
    );
  const content = { ...translated, layout: undefined };
  const tex = await rewriteCvTex(
    store,
    { ...settings, models: settings.cvModels },
    "Translate CV LaTeX",
    null,
    translateLatexSkill(other === "de" ? "German" : "English"),
    uploaded.source,
    content,
    runner,
    api,
  );
  const id = randomUUID();
  const folder = cvLocation(root, id);
  onRender?.();
  await mkdir(folder, { recursive: true });
  try {
    const otherPdf = await compileTex(
      await texCompiler(root),
      folder,
      other,
      tex,
    );
    const pages = { en: 0, de: 0 };
    pages[originalLanguage] = (
      await PDFDocument.load(uploaded.pdf)
    ).getPageCount();
    pages[other] = (await PDFDocument.load(otherPdf)).getPageCount();
    await Promise.all([
      writeFile(join(folder, `${originalLanguage}.tex`), uploaded.source),
      writeFile(join(folder, `${originalLanguage}.pdf`), uploaded.pdf),
    ]);
    const latest = store.settings();
    if (
      latest.profile.source !== source ||
      JSON.stringify(latest.profile.masters) !== JSON.stringify(masters)
    )
      throw new Error(
        "Your CV changed during rendering. Prepare the preview again.",
      );
    store.set("settings", {
      ...latest,
      profile: {
        ...latest.profile,
        cvMode: "latex",
        cvLayout: { id, source, uploadedSource: uploaded.filename, pages },
        approved: {},
      },
    });
  } catch (error) {
    if (dirname(resolve(folder)) === resolve(root, "cv-layouts"))
      await rm(folder, { recursive: true, force: true });
    throw error;
  }
}
