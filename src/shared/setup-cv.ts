import type {
  ApplyingMode,
  CvLayout,
  DocumentRecord,
  Profile,
  SetupDrafts,
} from "./types.js";

export function matchingCvPageCounts(layout: CvLayout) {
  return layout.pages.en === layout.pages.de;
}

export function uploadedCvLayout(profile: Profile) {
  const layout = profile.cvLayout;
  return layout?.uploadedSource && layout.source === profile.source
    ? layout
    : undefined;
}

export function setupApplying(
  profile: Profile,
  draft?: SetupDrafts["applying"],
) {
  const mode =
    draft?.mode ??
    (profile.cvMode === "latex" || uploadedCvLayout(profile)
      ? "tailored"
      : "as-is");
  return {
    mode,
    coverLetter:
      draft?.coverLetter ?? profile.coverLetter ?? mode === "tailored",
  };
}

export function setupCvDocuments(
  documents: DocumentRecord[],
  profile: Profile,
  mode: ApplyingMode,
) {
  const layout = uploadedCvLayout(profile);
  return documents.filter(
    ({ kind, id, cvInput }) =>
      kind === "cv" &&
      (mode === "tailored"
        ? id === layout?.source
        : !cvInput && id !== layout?.source),
  );
}

export function cvSetupIssue(
  documents: DocumentRecord[],
  profile: Profile,
  draft?: SetupDrafts["cv"],
  mode = setupApplying(profile).mode,
) {
  const cvs = setupCvDocuments(documents, profile, mode);
  if (!cvs.length)
    return mode === "tailored"
      ? "Upload your LaTeX CV to continue."
      : "Upload your PDF CV to continue.";
  if (mode === "tailored") {
    const layout = uploadedCvLayout(profile);
    if (layout && !matchingCvPageCounts(layout))
      return "The translated CV has a different page count. Select Render again to fit it to the original.";
    return profile.approved.en && profile.approved.de
      ? ""
      : "Approve your CV previews to continue.";
  }
  const selected =
    cvs.find(
      ({ id }) =>
        id ===
        (draft?.selectedId === null
          ? undefined
          : (draft?.selectedId ?? profile.source)),
    ) ?? cvs[0];
  if (selected.id !== profile.source)
    return "Analyze the selected CV before continuing.";
  const language = profile.originalLanguage;
  if (!profile.masters[language])
    return "Wait until Falcon finishes analyzing your CV.";
  return "";
}
