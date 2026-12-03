import type { Connection } from "../shared/types.js";

export function loginsForPortal(connections: Connection[], url: URL) {
  if (url.protocol !== "https:" || url.username || url.password) return [];
  return connections.filter(
    (login): login is Connection & { identity: string } =>
      login.kind === "site" && !!login.identity,
  );
}
