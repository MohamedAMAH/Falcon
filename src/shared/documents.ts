/* Every kind of document a person can upload, in the order they are offered. */
export const DOCUMENT_KINDS = [
  { value: "cv", label: "CV" },
  { value: "recommendation", label: "Recommendation letter or reference" },
  { value: "transcript", label: "Transcript of records" },
  { value: "degree", label: "Degree certificate" },
  { value: "enrollment", label: "Enrollment certificate" },
  { value: "language", label: "Language certificate" },
  { value: "certificate", label: "Course or training certificate" },
  { value: "permit", label: "Residence or work permit" },
  { value: "portfolio", label: "Portfolio or work sample" },
  { value: "other", label: "Other document" },
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number]["value"];

/* The kinds offered as attachments, which is everything except the CV. */
export const ATTACHMENT_KINDS = DOCUMENT_KINDS.filter(
  (kind) => kind.value !== "cv",
);

export const isDocumentKind = (value: unknown): value is DocumentKind =>
  DOCUMENT_KINDS.some((kind) => kind.value === value);

export const kindLabel = (kind: string) =>
  DOCUMENT_KINDS.find((item) => item.value === kind)?.label ?? "Document";

/* Reads which kind of document an employer's upload field asks for. */
export function documentKindFor(label: string): DocumentKind {
  const rules: [RegExp, DocumentKind][] = [
    [/recommendation|reference|referenz|empfehlung|zeugnis/i, "recommendation"],
    [/enrol|immatrikul|studienbescheinigung/i, "enrollment"],
    [/transcript|notenspiegel|leistungs|grades|noten/i, "transcript"],
    [/degree|diploma|diplom|urkunde|bachelor|master/i, "degree"],
    [/language|sprach|ielts|toefl|goethe|telc|testdaf|cefr/i, "language"],
    [/permit|visa|residence|aufenthalt|arbeitserlaubnis/i, "permit"],
    [/portfolio|work sample|arbeitsprobe/i, "portfolio"],
    [/certificate|zertifikat|bescheinigung|nachweis/i, "certificate"],
  ];
  return rules.find(([pattern]) => pattern.test(label))?.[1] ?? "other";
}
