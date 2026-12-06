import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const version = "0.17.0";
const releases: Record<string, [string, string]> = {
  "win32-x64": [
    "x86_64-pc-windows-msvc.zip",
    "f61ce51f0b0ade1015b7de7ef368541c5424e9756ecbd0d7af97d6d48030845f",
  ],
  "linux-x64": [
    "x86_64-unknown-linux-musl.tar.gz",
    "8533d07f9ccbd7a65824b9e0459041bca34af1eb33daba48f59215593753a3b7",
  ],
  "linux-arm64": [
    "aarch64-unknown-linux-musl.tar.gz",
    "b10954a95404f3ab2328d2fa59a5ebab8e657f893fab096f98be8db7c0c979b8",
  ],
};

const installing = new Map<string, Promise<string>>();

async function installCompiler(root: string) {
  const runtime = join(root, "tex-runtime", version);
  const executable = process.platform === "win32" ? "tectonic.exe" : "tectonic";
  const cached = join(runtime, executable);
  if (
    await access(cached).then(
      () => true,
      () => false,
    )
  )
    return cached;
  const release = releases[`${process.platform}-${process.arch}`];
  if (!release) throw new Error("This platform has no bundled LaTeX compiler.");
  const [asset, checksum] = release;
  await mkdir(runtime, { recursive: true });
  const stage = await mkdtemp(join(runtime, "download-"));
  try {
    const url = `https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${version}/tectonic-${version}-${asset}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
    if (!response.ok) throw new Error();
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== checksum)
      throw new Error();
    const archive = join(stage, asset);
    await writeFile(archive, bytes);
    await execute("tar", ["-xf", archive, "-C", stage], {
      windowsHide: true,
      timeout: 45_000,
    });
    const unpacked = join(stage, executable);
    if (process.platform !== "win32") await chmod(unpacked, 0o755);
    await rename(unpacked, cached);
    return cached;
  } catch {
    throw new Error(
      "Falcon couldn’t prepare the LaTeX compiler. Check your connection and try again.",
    );
  } finally {
    if (dirname(resolve(stage)) === resolve(runtime))
      await rm(stage, { recursive: true, force: true });
  }
}

export function texCompiler(root: string) {
  const pending = installing.get(root);
  if (pending) return pending;
  const compiler = installCompiler(root).finally(() => installing.delete(root));
  installing.set(root, compiler);
  return compiler;
}

export async function compileTex(
  executable: string,
  directory: string,
  filename: string,
  source: string,
) {
  const file = `${filename}.tex`;
  await writeFile(join(directory, file), source, "utf8");
  try {
    await execute(executable, ["-X", "compile", "--untrusted", file], {
      cwd: directory,
      windowsHide: true,
      timeout: 90_000,
      maxBuffer: 256_000,
    });
    return await readFile(join(directory, `${filename}.pdf`));
  } catch {
    throw new Error(
      "Falcon couldn’t render the LaTeX CV. Check that the source is self-contained and try again.",
    );
  }
}
