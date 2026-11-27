export const cvWritingOptions = [
  {
    id: "hyphens",
    label: "Avoid dashes in sentences",
    instruction:
      "Avoid hyphens and dashes in sentences. Keep date ranges, names and links intact.",
  },
  {
    id: "security",
    label: "Describe security work in its authorized context",
    instruction:
      "Describe security work with its documented authorization, impact, disclosure and verified fixes.",
  },
  {
    id: "ta",
    label: "Leave out teaching assistant work",
    instruction:
      "Leave out teaching assistant work unless a locked or mandatory entry requires it.",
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
