import { rmdirSync } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Store } from "../../storage/store.js";

const emptyFolderGrace = 15 * 60_000;

export async function pruneEmptyApplicationFolders(
  root: string,
  store: Store,
  folderInUse: () => boolean,
) {
  const parent = join(root, "applications");
  const cutoff = Date.now() - emptyFolderGrace;
  try {
    if (!(await lstat(parent)).isDirectory()) return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  for (const entry of await readdir(parent, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const jobId = Number(/^[\p{L}\p{N}-]+-(\d+)$/u.exec(entry.name)?.[1]);
    if (!Number.isSafeInteger(jobId) || jobId < 1) continue;

    const folder = join(parent, entry.name);
    try {
      const stats = await lstat(folder);
      if (!stats.isDirectory() || stats.mtimeMs > cutoff) continue;
      if (
        (await readdir(folder)).length ||
        folderInUse() ||
        store.application(jobId)
      )
        continue;
      // Remove only an empty directory and keep the final checks in the same main-process turn.
      rmdirSync(folder);
    } catch (error) {
      if (
        ![
          "ENOENT",
          "ENOTDIR",
          "ENOTEMPTY",
          "EEXIST",
          "EBUSY",
          "EACCES",
          "EPERM",
        ].includes((error as NodeJS.ErrnoException).code ?? "")
      )
        throw error;
    }
  }
}
