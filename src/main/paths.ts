import { join } from "node:path";
import type { Store } from "./store.js";

export const engineRoot = (userData: string) => join(userData, "workspace");

export function localFiles(
  store: Store,
  root: string,
  group: "originals" | "draft",
  id: string | number,
  file?: string,
) {
  if (group === "originals") {
    const item = store.documents().find((document) => document.id === id);
    if (item) return join(root, "originals", item.id, item.filename);
  } else if (typeof id === "number") {
    const draft = store.draft(id);
    if (
      draft &&
      file &&
      (draft.files.includes(file) ||
        file === (draft.editableCv ?? "editable-cv.html"))
    )
      return join(draft.folder, file);
  }
  throw new Error("This document could not be found.");
}
