import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { PDFDocument } from "pdf-lib";
import type { Language, Resume } from "../../../shared/types.js";
import { translateLatexSkill } from "./prompt-cv-layout.js";
import { requestModel, type SessionRunner } from "../../integrations/models/subscription.js";
import type { ModelApi } from "../../integrations/models/model-api.js";
import { compileTex, texCompiler } from "../../integrations/latex/tectonic.js";
import type { Store } from "../../storage/store.js";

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

export function cvLayoutPdfPath(root: string, id: string, language: Language) {
  return join(cvLocation(root, id), `${language}.pdf`);
}

export function readCvLayoutPdf(root: string, id: string, language: Language) {
  return readFile(cvLayoutPdfPath(root, id, language));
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
  const targetPages = (await PDFDocument.load(uploaded.pdf)).getPageCount();
  const language = other === "de" ? "German" : "English";
  const id = randomUUID();
  const folder = cvLocation(root, id);
  let translatedPages: number | undefined;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const tex = await rewriteCvTex(
        store,
        { ...settings, models: settings.cvModels },
        "Translate CV LaTeX",
        null,
        translateLatexSkill(
          language,
          targetPages,
          translatedPages === undefined
            ? undefined
            : { pages: translatedPages, allowSpacingAdjustments: attempt === 2 },
        ),
        uploaded.source,
        content,
        runner,
        api,
      );
      if (attempt === 0) {
        onRender?.();
        await mkdir(folder, { recursive: true });
      }
      const otherPdf = await compileTex(await texCompiler(root), folder, other, tex);
      translatedPages = (await PDFDocument.load(otherPdf)).getPageCount();
      if (translatedPages === targetPages) break;
    }
    if (translatedPages !== targetPages)
      throw new Error(
        `Falcon couldn’t fit the translated CV into ${targetPages} ${targetPages === 1 ? "page" : "pages"}. Try rendering it again.`,
      );
    const pages = { en: 0, de: 0 };
    pages[originalLanguage] = targetPages;
    pages[other] = translatedPages;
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
