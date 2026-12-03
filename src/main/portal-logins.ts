import type { Connection } from "../shared/types.js";
import type { Store } from "./store.js";

const retryDelay = 30 * 60_000;
const pendingDelay = 2 * 60_000;
const verificationDelay = 5 * 60_000;
const activeSignIns = new WeakMap<Store, Set<string>>();
type PortalAccountState = "registering" | "sign-in" | "verified";

export function securePortalUrl(url: URL) {
  return url.protocol === "https:" && !url.username && !url.password;
}

export function loginsForPortal(connections: Connection[], url: URL) {
  if (!securePortalUrl(url)) return [];
  return connections.filter(
    (login): login is Connection & { identity: string } =>
      login.kind === "site" && !!login.identity,
  );
}

export function portalLoginScope(url: URL, company: string) {
  const employer = company
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  return securePortalUrl(url) && employer
    ? JSON.stringify([url.origin, employer])
    : null;
}

export function availablePortalLogins<T extends { id: string }>(
  store: Store,
  portal: string | null,
  logins: T[],
  time = Date.now(),
) {
  if (!portal) return logins;
  const history = new Map(
    store
      .rows(
        "SELECT connection_id, verified_at, retry_after FROM portal_login_history WHERE portal=?",
        portal,
      )
      .map((row) => [String(row.connection_id), row]),
  );
  return logins
    .filter(({ id }) => Number(history.get(id)?.retry_after ?? 0) <= time)
    .sort(
      (a, b) =>
        Number(history.get(b.id)?.verified_at ?? 0) -
        Number(history.get(a.id)?.verified_at ?? 0),
    );
}

export function rememberPortalLogin(
  store: Store,
  portal: string | null,
  connectionId: string,
  outcome: "pending" | "accepted" | "rejected",
  time = Date.now(),
) {
  if (!portal) return;
  store.run(
    `INSERT INTO portal_login_history (portal, connection_id, verified_at, retry_after)
     SELECT ?, id, ?, ? FROM connections WHERE id=? AND json_extract(data, '$.kind')='site'
     ON CONFLICT (portal, connection_id) DO UPDATE SET
       verified_at=CASE WHEN ? THEN portal_login_history.verified_at ELSE excluded.verified_at END,
       retry_after=excluded.retry_after`,
    portal,
    outcome === "accepted" ? time : null,
    outcome === "accepted"
      ? 0
      : time + (outcome === "pending" ? pendingDelay : retryDelay),
    connectionId,
    Number(outcome === "pending"),
  );
  if (outcome === "accepted")
    savePortalAccount(store, portal, connectionId, "verified");
}

export function portalAccount(store: Store, portal: string | null) {
  if (!portal) return null;
  const account = store.row(
    "SELECT connection_id, state FROM portal_accounts WHERE portal=?",
    portal,
  );
  if (account)
    return {
      id: account.connection_id ? String(account.connection_id) : null,
      state: account.state as PortalAccountState,
    };
  const verified = store.row(
    "SELECT connection_id FROM portal_login_history WHERE portal=? AND verified_at IS NOT NULL ORDER BY verified_at DESC LIMIT 1",
    portal,
  );
  if (!verified) return null;
  const id = String(verified.connection_id);
  savePortalAccount(store, portal, id, "verified");
  return { id, state: "verified" as const };
}

export function savePortalAccount(
  store: Store,
  portal: string | null,
  id: string | null,
  state: PortalAccountState,
) {
  if (!portal) return;
  store.run(
    `INSERT INTO portal_accounts (portal, connection_id, state)
     VALUES (?, (SELECT id FROM connections WHERE id=?), ?)
     ON CONFLICT (portal) DO UPDATE SET
       connection_id=excluded.connection_id, state=excluded.state`,
    portal,
    id,
    state,
  );
}

const signInPauseKey = (origin: string) => `portal-sign-in-pause:${origin}`;

export function pausePortalSignIns(store: Store, origin: string) {
  store.set(signInPauseKey(origin), Date.now() + verificationDelay);
}

export function portalSignInsPaused(store: Store, origin: string) {
  return store.get(signInPauseKey(origin), 0) > Date.now();
}

export function holdPortalSignIn(store: Store, origin: string) {
  let origins = activeSignIns.get(store);
  if (!origins) {
    origins = new Set();
    activeSignIns.set(store, origins);
  }
  if (origins.has(origin)) return null;
  origins.add(origin);
  return () => origins.delete(origin);
}
