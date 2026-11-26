import { readFileSync } from "node:fs";

export const appInfo = JSON.parse(
  readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
) as { name: string; productName: string; version: string };
