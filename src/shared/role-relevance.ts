import { fieldFor, foldOccupation, normalizeFields } from "./occupations.js";
import type { Posting, Preferences } from "./types.js";
import { dayMs } from "./posting-freshness.js";

const unrelatedTitle =
  /^(?:(?:senior|junior|lead) )?(?:executive assistant|retail sales associate|hr business partner|recruiter|lagerhelfer|verkaufer|personalreferent|stadtplaner|regionalplaner|regionalpaner|lehrkraft|servicemitarbeiter|personliche assistenz)(?: |$)/;
const unrelatedStudentTitle =
  /^(?:werkstudent(?:in)?|praktikant(?:in)?|praktikum)\b.*\b(?:marketing|social media|buchhaltung|bauleitung tiefbau|festivalburo|facility management)\b/;
const workFocus = [
  [
    "systems-and-embedded",
    /^(?:(?:senior|junior|lead) )?embedded (?:software ?(?:entwickler|developer|engineer)|entwickler|engineer)\b/,
  ],
  [
    "it-consulting",
    /\b(?:consultant|consulting|unternehmensberater|it berater|it beratung)\b/,
  ],
  [
    "technical-sales",
    /\b(?:presales|pre sales|sales engineer|account executive|technischer vertrieb)\b/,
  ],
  [
    "project-management",
    /\b(?:project manager|projektleiter|projektmanager|product manager|produktmanager)\b/,
  ],
  [
    "it-operations",
    /\b(?:helpdesk|service desk|it support|it servicetechniker|it supporter)\b/,
  ],
] as const;

const recognitionAliases: Record<string, readonly string[]> = {
  "software-development": [
    "Software-Entwickler", "Softwareentwicklerin", "Java Entwickler",
    "Python Developer", ".NET Developer", "C# Entwickler",
  ],
  "full-stack-development": [
    "Fullstack Developer", "Fullstack Engineer", "Full Stack Entwickler",
    "Fullstack Software Entwickler",
  ],
  "data-analytics": ["Datenanalystin", "Data Analytics Specialist"],
  "data-engineering": ["Data-Engineer", "Dateningenieurin"],
};

export function seniorTitle(title: string) {
  return /\b(?:senior|lead developer|lead engineer|principal|staff engineer|leitender|teamleitung)\b/
    .test(foldOccupation(title));
}

export function createTitleRoleClassifier(preferences: Preferences) {
  const selected = normalizeFields(preferences.occupations);
  const terms = selected
    .flatMap((id) =>
      [...(fieldFor(id)?.terms ?? [id]), ...(recognitionAliases[id] ?? [])].map((term) => ({
        id,
        term: foldOccupation(term),
      })),
    )
    .sort((a, b) => b.term.length - a.term.length);
  return (job: Pick<Posting, "title">) => {
    const title = foldOccupation(job.title.replace(/(?:\*|:|·)in(?:nen)?\b/giu, ""))
      .replace(/[,;:!?®™()[\]]+/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
    const match = terms.find(
      ({ term }) => term && (" " + title + " ").includes(" " + term + " "),
    );
    const focus = workFocus.find(([, pattern]) => pattern.test(title))?.[0];
    return {
      match: match?.id,
      focus,
      focusSelected: focus !== undefined && selected.includes(focus),
      clearlyUnrelated: !match && (unrelatedTitle.test(title) || unrelatedStudentTitle.test(title)),
    };
  };
}

export function sortingPriority(
  job: Pick<Posting, "title" | "postedAt">,
  classify: ReturnType<typeof createTitleRoleClassifier>,
  now: number,
) {
  const role = classify(job);
  const fresh = Date.parse(job.postedAt ?? "") >= now - 3 * dayMs;
  const rank = role.match && !role.focus ? 3 : role.focus && !role.focusSelected ? 0 : 1;
  return rank + Number(fresh);
}
