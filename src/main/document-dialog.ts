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
  multiple = kind !== "cv",
) {
  if (!isDocumentKind(kind)) {
    throw new Error("Choose a document type.");
  }
  const result = await dialog.showOpenDialog(window, {
    title: kind === "cv" ? "Choose your CV" : "Import documents",
    properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
    filters: [{ name: "PDF documents", extensions: ["pdf"] }],
  });
  if (!result.canceled)
    await importDocuments(store, root, result.filePaths, kind);
}
