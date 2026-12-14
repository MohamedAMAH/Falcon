import { fieldFor, foldOccupation, normalizeFields } from "./occupations.js";
import type { Posting, Preferences } from "./types.js";

const unrelatedTitle =
  /^(?:(?:senior|junior|lead) )?(?:executive assistant|retail sales associate|hr business partner|recruiter|lagerhelfer|verkaufer|personalreferent)(?: |$)/;
const workFocus = [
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

export function createTitleRoleClassifier(preferences: Preferences) {
  const selected = normalizeFields(preferences.occupations);
  const terms = selected
    .flatMap((id) =>
      (fieldFor(id)?.terms ?? [id]).map((term) => ({
        id,
        term: foldOccupation(term),
      })),
    )
    .sort((a, b) => b.term.length - a.term.length);
  return (job: Pick<Posting, "title">) => {
    const title = foldOccupation(job.title);
    const match = terms.find(
      ({ term }) => term && (" " + title + " ").includes(" " + term + " "),
    );
    const focus = workFocus.find(([, pattern]) => pattern.test(title))?.[0];
    return {
      match: match?.id,
      focus,
      focusSelected: focus !== undefined && selected.includes(focus),
      clearlyUnrelated: !match && unrelatedTitle.test(title),
    };
  };
}
