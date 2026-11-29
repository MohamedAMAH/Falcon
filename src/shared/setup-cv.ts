import type { DocumentRecord, Profile, SetupDrafts } from "./types.js";

export function cvSetupIssue(
  documents: DocumentRecord[],
  profile: Profile,
  draft?: SetupDrafts["cv"],
) {
  const cvs = documents.filter(({ kind }) => kind === "cv");
  if (!cvs.length) return "Upload your CV as a PDF to continue.";
  const selected = draft?.selectedId === null ? cvs[0].id : draft?.selectedId;
  if (selected && selected !== profile.source)
    return "Analyze the selected CV before continuing.";
  const language = profile.originalLanguage;
  if (!profile.masters[language])
    return "Wait until Falcon finishes analyzing your CV.";
  if (!profile.approved[language])
    return "Review and save your CV details to continue.";
  if (language !== "de" && !profile.approved.de)
    return "Review and save the German CV to continue.";
  if (draft?.edits) return "Save your CV edits to continue.";
  return "";
}
