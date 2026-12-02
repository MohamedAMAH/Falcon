import type { Application, Connection } from "../shared/types.js";
import type { Store } from "./store.js";

export function portalOrigins(login: Connection): string[] {
  if (login.kind !== "site" || !login.identity) return [];
  if (login.portalOrigins) return login.portalOrigins;
  try {
    const url = new URL(
      login.label.includes("://") ? login.label : `https://${login.label}`,
    );
    return url.protocol === "https:" && !url.username && !url.password
      ? [url.origin]
      : [];
  } catch {
    return [];
  }
}

export function loginForPortal(connections: Connection[], url: URL) {
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const matches = connections.filter((login) =>
    portalOrigins(login).includes(url.origin),
  );
  return matches.length === 1 ? matches[0] : null;
}

export function linkPortalLogin(
  store: Store,
  application: Application,
  connectionId: string,
) {
  const origin = application.loginOrigin;
  const route = new URL(application.route);
  if (
    application.state !== "needs-input" ||
    !origin ||
    route.protocol !== "https:" ||
    route.username ||
    route.password ||
    origin !== route.origin
  )
    throw new Error(
      "This application is no longer waiting for a portal login.",
    );
  const logins = store
    .connections()
    .filter((login) => login.kind === "site" && login.identity);
  const selected = logins.find((login) => login.id === connectionId);
  const secret = selected && store.secret(selected.id);
  if (!selected || !secret) throw new Error("Choose an available saved login.");
  for (const login of logins) {
    if (login.id === selected.id) continue;
    const origins = portalOrigins(login);
    if (!origins.includes(origin)) continue;
    const encrypted = store.secret(login.id);
    if (encrypted)
      store.saveConnection(
        {
          ...login,
          portalOrigins: origins.filter((value) => value !== origin),
        },
        encrypted,
      );
  }
  store.saveConnection(
    {
      ...selected,
      portalOrigins: [...new Set([...portalOrigins(selected), origin])],
    },
    secret,
  );
}
