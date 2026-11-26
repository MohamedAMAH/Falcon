import type { DocumentRecord, Profile } from "./types.js";

export function cvSetupIssue(documents: DocumentRecord[], profile: Profile) {
  if (!documents.some(({ kind }) => kind === "cv"))
    return "Upload your CV as a PDF to continue.";
  const language = profile.originalLanguage;
  if (!profile.masters[language])
    return "Wait until Falcon finishes analyzing your CV.";
  if (!profile.approved[language])
    return "Review and confirm your CV details to continue.";
  return "";
}
