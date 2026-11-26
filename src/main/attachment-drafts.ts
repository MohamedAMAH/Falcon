import { randomUUID } from "node:crypto";
import { mkdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { shell, type BrowserWindow } from "electron";
import { currentDocuments, isDocumentKind } from "../shared/documents.js";
import type {
  AttachmentChanges,
  DocumentRecord,
  StagedAttachment,
} from "../shared/types.js";
import { pickPdfs } from "./document-dialog.js";
import { readDocumentPdf } from "./documents.js";
import { now, type Store } from "./store.js";

function originalFolder(root: string, document: DocumentRecord) {
  return join(root, "originals", document.id);
}

async function removeOriginal(root: string, document: DocumentRecord) {
  const folder = originalFolder(root, document);
  await Promise.allSettled([unlink(join(folder, document.filename))]);
  await rmdir(folder);
}

export class AttachmentDrafts {
  private files = new Map<string, { source: string; bytes: Buffer }>();
  private saving = false;

  snapshot(): StagedAttachment[] {
    return [...this.files].map(([id, file]) => ({
      id,
      filename: basename(file.source),
    }));
  }

  async pick(window: BrowserWindow, id: string) {
    const {
      canceled,
      filePaths: [source],
    } = await pickPdfs(window, "Choose an additional document");
    if (canceled || !source) return false;
    this.files.set(id, { source, bytes: await readDocumentPdf(source) });
    return true;
  }

  async open(id: string) {
    const file = this.files.get(id);
    if (!file || (await shell.openPath(file.source)))
      throw new Error("The selected PDF could not be opened.");
  }

  discard(ids: string[]) {
    for (const id of ids) this.files.delete(id);
  }

  async save(
    store: Store,
    root: string,
    { rows, removed }: AttachmentChanges,
    advance: () => void,
  ) {
    if (this.saving) throw new Error("Documents are already being saved.");
    const saved = store
      .documents()
      .filter((document) => document.kind !== "cv");
    const slot = (document: DocumentRecord) =>
      document.attachmentSlot ?? document.id;
    const existing = new Map(
      currentDocuments(saved).map((document) => [slot(document), document]),
    );
    const deleted = new Set(removed);
    const toRemove = saved.filter((document) => deleted.has(slot(document)));
    const created: DocumentRecord[] = [];
    const updated: DocumentRecord[] = [];
    const seen = new Set<string>();

    this.saving = true;
    try {
      for (const { id, kind } of rows) {
        if (
          !id ||
          seen.has(id) ||
          deleted.has(id) ||
          kind === "cv" ||
          !isDocumentKind(kind)
        )
          throw new Error("Check the additional document types.");
        seen.add(id);
        const draft = this.files.get(id);
        const previous = existing.get(id);
        if (draft) {
          const document = {
            id: randomUUID(),
            filename: basename(draft.source),
            kind,
            imported: now(),
            attachmentSlot: id,
          };
          const folder = originalFolder(root, document);
          await mkdir(folder, { recursive: true });
          created.push(document);
          await writeFile(join(folder, document.filename), draft.bytes);
        } else if (previous && previous.kind !== kind) {
          updated.push({ ...previous, kind });
        }
      }
      store.atomic(() => {
        for (const document of created) store.saveDocument(document);
        for (const document of updated) store.updateDocument(document);
        for (const document of toRemove) store.removeDocument(document.id);
        advance();
      });
    } catch (error) {
      await Promise.allSettled(
        created.map((document) => removeOriginal(root, document)),
      );
      throw error;
    } finally {
      this.saving = false;
    }
    this.files.clear();
    await Promise.allSettled(
      toRemove.map((document) => removeOriginal(root, document)),
    );
  }
}
