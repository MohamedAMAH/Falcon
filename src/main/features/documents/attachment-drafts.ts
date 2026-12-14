import { randomUUID } from "node:crypto";
import { mkdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { shell, type BrowserWindow } from "electron";
import { currentDocuments, isDocumentKind } from "../../../shared/documents.js";
import type {
  AttachmentChanges,
  DocumentRecord,
  Snapshot,
} from "../../../shared/types.js";
import { pickPdfs } from "./document-dialog.js";
import { readDocumentPdf } from "./documents.js";
import { now, type Store } from "../../storage/store.js";

const DRAFT_KEY = "setup-attachment-drafts";

interface DraftState {
  files: [id: string, source: string][];
  changes?: AttachmentChanges;
}

function originalFolder(root: string, document: DocumentRecord) {
  return join(root, "originals", document.id);
}

async function removeOriginal(root: string, document: DocumentRecord) {
  const folder = originalFolder(root, document);
  await Promise.allSettled([unlink(join(folder, document.filename))]);
  await rmdir(folder);
}

export class AttachmentDrafts {
  private saving = false;
  private stagingRoot: string;

  constructor(
    private store: Store,
    root: string,
  ) {
    this.stagingRoot = join(root, "setup-attachments");
    if (!store.get("settings", null))
      store.removeValue(DRAFT_KEY);
  }

  private async removeStaged(source: string) {
    const folder = dirname(source);
    if (dirname(folder) !== this.stagingRoot) return;
    await Promise.allSettled([unlink(source)]);
    await rmdir(folder);
  }

  private get state() {
    return this.store.get<DraftState>(DRAFT_KEY, { files: [] });
  }

  snapshot(): Pick<Snapshot, "stagedAttachments" | "attachmentChanges"> {
    const { files, changes } = this.state;
    return {
      stagedAttachments: files.map(([id, source]) => ({
        id,
        filename: basename(source),
      })),
      attachmentChanges: changes,
    };
  }

  async pick(window: BrowserWindow, id: string) {
    const {
      canceled,
      filePaths: [source],
    } = await pickPdfs(window, "Choose an additional document");
    if (canceled || !source) return false;
    const bytes = await readDocumentPdf(source);
    const folder = join(this.stagingRoot, randomUUID());
    const copy = join(folder, basename(source));
    await mkdir(folder, { recursive: true });
    const state = this.state;
    const files = new Map(state.files);
    const previous = files.get(id);
    try {
      await writeFile(copy, bytes);
      const latest = this.state;
      this.store.set(DRAFT_KEY, {
        ...latest,
        files: [...new Map(latest.files).set(id, copy)],
      });
    } catch (error) {
      await Promise.allSettled([this.removeStaged(copy)]);
      throw error;
    }
    if (previous) await Promise.allSettled([this.removeStaged(previous)]);
    return true;
  }

  async open(id: string) {
    const source = new Map(this.state.files).get(id);
    if (!source || (await shell.openPath(source)))
      throw new Error("The selected PDF could not be opened.");
  }

  async edit(changes: AttachmentChanges) {
    const removed = new Set(changes.removed);
    const { files: current } = this.state;
    const files = current.filter(([id]) => !removed.has(id));
    this.store.set(DRAFT_KEY, { files, changes });
    await Promise.allSettled(
      current
        .filter(([id]) => removed.has(id))
        .map(([, source]) => this.removeStaged(source)),
    );
  }

  async save(
    root: string,
    { rows, removed }: AttachmentChanges,
    advance: () => void,
  ) {
    if (this.saving) throw new Error("Documents are already being saved.");
    const { store } = this;
    const files = new Map(this.state.files);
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
        const source = files.get(id);
        const previous = existing.get(id);
        if (source) {
          const filename = basename(source);
          const bytes = await readDocumentPdf(source).catch(() => {
            throw new Error(
              `Couldn’t read ${filename}. Choose the PDF again before continuing.`,
            );
          });
          const document = {
            id: randomUUID(),
            filename,
            kind,
            imported: now(),
            attachmentSlot: id,
          };
          const folder = originalFolder(root, document);
          await mkdir(folder, { recursive: true });
          created.push(document);
          await writeFile(join(folder, document.filename), bytes);
        } else if (previous && previous.kind !== kind) {
          updated.push({ ...previous, kind });
        }
      }
      store.atomic(() => {
        for (const document of created) store.saveDocument(document);
        for (const document of updated) store.updateDocument(document);
        for (const document of toRemove) store.removeDocument(document.id);
        advance();
        store.set(DRAFT_KEY, { files: [], changes: { rows, removed: [] } });
      });
    } catch (error) {
      await Promise.allSettled(
        created.map((document) => removeOriginal(root, document)),
      );
      throw error;
    } finally {
      this.saving = false;
    }
    await Promise.allSettled([
      ...toRemove.map((document) => removeOriginal(root, document)),
      ...[...files.values()].map((source) => this.removeStaged(source)),
    ]);
  }
}
