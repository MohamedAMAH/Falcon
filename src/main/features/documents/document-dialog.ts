import { dialog, type BrowserWindow } from "electron";
import type { DocumentRecord } from "../../../shared/types.js";
import { importDocuments } from "./documents.js";
import { isDocumentKind } from "../../../shared/documents.js";
import type { Store } from "../../storage/store.js";

export function pickPdfs(
  window: BrowserWindow,
  title: string,
  multiple = false,
) {
  return dialog.showOpenDialog(window, {
    title,
    properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
    filters: [{ name: "PDF documents", extensions: ["pdf"] }],
  });
}

export async function chooseDocuments(
  window: BrowserWindow,
  store: Store,
  root: string,
  kind: DocumentRecord["kind"],
  onSelected?: () => void,
) {
  if (!isDocumentKind(kind)) {
    throw new Error("Choose a document type.");
  }
  const result = await pickPdfs(
    window,
    kind === "cv" ? "Choose your CV" : "Import documents",
    kind !== "cv",
  );
  if (result.canceled || result.filePaths.length === 0) return false;
  onSelected?.();
  await importDocuments(store, root, result.filePaths, kind);
  return true;
}
