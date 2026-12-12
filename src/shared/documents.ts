import { fullName } from "./resume.js";
import type { DocumentRecord, Profile } from "./types.js";

export const legacyApplicationPdfs = {
  cv: "cv.pdf",
  coverLetter: "cover-letter.pdf",
};

const applicationPdfSuffixes = {
  cv: "CV.pdf",
  coverLetter: "CoverLetter.pdf",
};

export type ApplicationPdfNames = typeof applicationPdfSuffixes;

export function applicationPdfNames(profile: Profile): ApplicationPdfNames {
  const resume =
    profile.masters[profile.originalLanguage] ??
    profile.masters.en ??
    profile.masters.de;
  const name = resume
    ? fullName(resume).normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "")
    : "";
  const stem = Array.from(name).slice(0, 64).join("");
  if (!stem) return legacyApplicationPdfs;
  return {
    cv: stem + applicationPdfSuffixes.cv,
    coverLetter: stem + applicationPdfSuffixes.coverLetter,
  };
}

export function applicationPdfKind(file: string) {
  return (["cv", "coverLetter"] as const).find(
    (kind) =>
      file === legacyApplicationPdfs[kind] ||
      file.endsWith(applicationPdfSuffixes[kind]),
  );
}

/* Every kind of document a person can upload, in the order they are offered. */
export const DOCUMENT_KINDS = [
  { value: "cv", label: "CV" },
  { value: "cover_letter", label: "Cover letter" },
  { value: "motivation_letter", label: "Motivation letter" },
  { value: "employment_reference", label: "Employment reference" },
  { value: "interim_reference", label: "Interim employment reference" },
  {
    value: "internship_certificate",
    label: "Internship certificate or reference",
  },
  { value: "recommendation", label: "Recommendation letter or reference" },
  {
    value: "service_evaluation",
    label: "Public service performance evaluation",
  },
  { value: "degree", label: "Graduation certificate" },
  { value: "transcript", label: "Transcript of records" },
  {
    value: "school_certificate",
    label: "School report or leaving certificate",
  },
  { value: "enrollment", label: "Enrollment certificate" },
  {
    value: "vocational_qualification",
    label: "Vocational qualification certificate",
  },
  { value: "certificate", label: "Course or training certificate" },
  { value: "language", label: "Language certificate" },
  { value: "portfolio", label: "Portfolio or work sample" },
  {
    value: "recognition",
    label: "Qualification recognition or comparability statement",
  },
  { value: "certified_translation", label: "Certified translation" },
  {
    value: "professional_license",
    label: "Professional license or registration",
  },
  { value: "permit", label: "Residence or work permit" },
  { value: "driver_license", label: "Driver’s license" },
  { value: "criminal_record", label: "Certificate of good conduct" },
  {
    value: "disability_proof",
    label: "Proof of disability or equivalent status",
  },
  { value: "identity_document", label: "Passport or identity card" },
  { value: "vaccination_record", label: "Vaccination or immunity record" },
  { value: "medical_certificate", label: "Medical fitness certificate" },
  { value: "publication_list", label: "List of publications" },
  { value: "research_statement", label: "Research statement or proposal" },
  { value: "teaching_statement", label: "Teaching statement or portfolio" },
  { value: "funding_record", label: "Research funding record" },
  { value: "application_form", label: "Application form" },
  { value: "cover_sheet", label: "Application cover sheet" },
  { value: "attachment_list", label: "List of attachments" },
  { value: "application_bundle", label: "Complete application documents" },
  { value: "other", label: "Other document" },
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number]["value"];

/* The kinds offered as attachments, which is everything except the CV. */
export const ATTACHMENT_KINDS = DOCUMENT_KINDS.filter(
  (kind) => kind.value !== "cv",
);

export function nextAttachmentKind(
  added: readonly { kind: DocumentKind }[],
  options: readonly (typeof ATTACHMENT_KINDS)[number][] = ATTACHMENT_KINDS,
) {
  const used = new Set(added.map(({ kind }) => kind));
  return options.find(({ value }) => !used.has(value))?.value ?? "other";
}

export const isDocumentKind = (value: unknown): value is DocumentKind =>
  DOCUMENT_KINDS.some((kind) => kind.value === value);

export const kindLabel = (kind: string) =>
  DOCUMENT_KINDS.find((item) => item.value === kind)?.label ?? "Document";

export function currentDocuments(documents: DocumentRecord[]) {
  const slots = new Set<string>();
  return documents.filter((document) => {
    const slot = document.attachmentSlot ?? document.id;
    if (slots.has(slot)) return false;
    slots.add(slot);
    return true;
  });
}

/* Reads which kind of document an employer's upload field asks for. */
export function documentKindFor(label: string): DocumentKind {
  const rules: [RegExp, DocumentKind][] = [
    [/anlagenverzeichnis|list of attachments/i, "attachment_list"],
    [/bewerbungsformular|personalbogen|application form/i, "application_form"],
    [/deckblatt|cover sheet/i, "cover_sheet"],
    [
      /motivationsschreiben|motivation letter|letter of motivation/i,
      "motivation_letter",
    ],
    [/anschreiben|bewerbungsschreiben|cover letter/i, "cover_letter"],
    [/beglaubigt.*übersetzung|certified translation/i, "certified_translation"],
    [
      /anerkennungsbescheid|zeugnisbewertung|gleichwertigkeitsbescheid|recognition.*qualification|qualification recognition|statement of comparability/i,
      "recognition",
    ],
    [
      /führungszeugnis|certificate of good conduct|police clearance|criminal record/i,
      "criminal_record",
    ],
    [
      /schwerbehind|gleichstellungsbescheid|proof of disability/i,
      "disability_proof",
    ],
    [
      /impfnachweis|impfausweis|masernschutz|vaccination|immunity record/i,
      "vaccination_record",
    ],
    [
      /gesundheitszeugnis|ärztliches attest|ärztliche bescheinigung|medical fitness certificate/i,
      "medical_certificate",
    ],
    [/personalausweis|reisepass|passport|identity card/i, "identity_document"],
    [
      /führerschein|fahrerlaubnis|driving licen[cs]e|driver.s licen[cs]e/i,
      "driver_license",
    ],
    [
      /approbation|berufserlaubnis|berufszulassung|professional licen[cs]e|professional registration/i,
      "professional_license",
    ],
    [/zwischenzeugnis|interim.*reference/i, "interim_reference"],
    [
      /praktikumszeugnis|praktikumsbescheinigung|internship (?:certificate|reference)/i,
      "internship_certificate",
    ],
    [
      /arbeitszeugnis|tätigkeitsnachweis|beschäftigungsnachweis|employment reference|work reference/i,
      "employment_reference",
    ],
    [
      /dienstliche beurteilung|public service performance evaluation/i,
      "service_evaluation",
    ],
    [/recommendation|reference|referenz|empfehlung/i, "recommendation"],
    [/enrol|immatrikul|studienbescheinigung/i, "enrollment"],
    [
      /transcript|notenspiegel|leistungsübersicht|grades|notenübersicht/i,
      "transcript",
    ],
    [
      /schulzeugnis|schulabschluss|abitur|realschul|hauptschul|school (?:report|leaving certificate)/i,
      "school_certificate",
    ],
    [
      /berufsabschluss|ausbildungszeugnis|gesellenbrief|meisterbrief|vocational qualification/i,
      "vocational_qualification",
    ],
    [/graduation certificate|abschlusszeugnis|degree|diploma|diplom|urkunde|bachelor|master/i, "degree"],
    [/language|sprach|ielts|toefl|goethe|telc|testdaf|cefr/i, "language"],
    [
      /work permit|residence permit|visa|aufenthalt|arbeitserlaubnis/i,
      "permit",
    ],
    [
      /lehrkonzept|lehrportfolio|teaching (?:statement|portfolio)/i,
      "teaching_statement",
    ],
    [
      /forschungskonzept|forschungsvorhaben|research (?:statement|proposal)/i,
      "research_statement",
    ],
    [
      /publikations(?:liste|verzeichnis)|schriftenverzeichnis|list of publications/i,
      "publication_list",
    ],
    [/drittmittel|research funding/i, "funding_record"],
    [/portfolio|work sample|arbeitsprobe/i, "portfolio"],
    [/certificate|zertifikat|bescheinigung|nachweis/i, "certificate"],
  ];
  return rules.find(([pattern]) => pattern.test(label))?.[1] ?? "other";
}
