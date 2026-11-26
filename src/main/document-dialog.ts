import { dialog, type BrowserWindow } from "electron";
import type { DocumentRecord } from "../shared/types.js";
import { importDocuments } from "./documents.js";
import { isDocumentKind } from "../shared/documents.js";
import type { Store } from "./store.js";

export async function chooseDocuments(
  window: BrowserWindow,
  store: Store,
  root: string,
  kind: DocumentRecord["kind"],
  attachmentSlot?: string,
) {
  if (!isDocumentKind(kind)) {
    throw new Error("Choose a document type.");
  }
  const multiple = kind !== "cv" && !attachmentSlot;
  const result = await dialog.showOpenDialog(window, {
    title: kind === "cv" ? "Choose your CV" : "Import documents",
    properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
    filters: [{ name: "PDF documents", extensions: ["pdf"] }],
  });
  if (result.canceled || result.filePaths.length === 0) return false;
  await importDocuments(store, root, result.filePaths, kind, attachmentSlot);
  return true;
}
