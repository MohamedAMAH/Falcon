import type { DocumentRecord, Profile } from "./types.js";

export function cvSetupIssue(documents: DocumentRecord[], profile: Profile) {
  if (!documents.some(({ kind }) => kind === "cv"))
    return "Upload your CV as a PDF to continue.";
  const language = profile.originalLanguage;
  if (!profile.masters[language])
    return "Wait until Falcon finishes analyzing your CV.";
  if (!profile.approved[language])
    return "Review and save your CV details to continue.";
  if (language !== "de" && !profile.approved.de)
    return "Review and save the German CV to continue.";
  return "";
}
