import type { Profile } from "./types.js";

export const cvWritingOptions = [
  {
    id: "hyphens",
    label: "Avoid dashes in sentences",
    instruction:
      "Avoid hyphens and dashes in sentences. Keep date ranges, names and links intact.",
  },
] as const;

export const letterWritingOptions = [
  {
    id: "short",
    label: "Keep it to one page",
    instruction:
      "Keep the letter to one page with four or five short paragraphs.",
  },
  {
    id: "stack",
    label: "Avoid repeating the company’s technology list",
    instruction:
      "Explain the candidate's work and its relevance instead of repeating the company's technology list.",
  },
  {
    id: "greeting",
    label: "Greet the team when no contact is named",
    instruction:
      "Greet the hiring team in the letter's language when no contact is named.",
  },
  {
    id: "start",
    label: "Mention immediate availability when confirmed",
    instruction:
      "Mention immediate availability only when the candidate has confirmed it.",
  },
] as const;
type TailoringChoices = Pick<
  Profile,
  "pageLimit" | "preferredLanguage" | "tailoring"
>;

export function tailoringChanged(
  saved: TailoringChoices,
  draft: TailoringChoices,
) {
  const previous = saved.tailoring;
  const next = draft.tailoring;
  const sameOptions = (left: string[], right: string[]) =>
    left.length === right.length && left.every((id) => right.includes(id));
  return (
    !previous ||
    !next ||
    saved.pageLimit !== draft.pageLimit ||
    saved.preferredLanguage !== draft.preferredLanguage ||
    previous.fillLastPage !== next.fillLastPage ||
    previous.coverLetterLanguage !== next.coverLetterLanguage ||
    !sameOptions(previous.cvWriting, next.cvWriting) ||
    !sameOptions(previous.coverLetterWriting, next.coverLetterWriting)
  );
}
