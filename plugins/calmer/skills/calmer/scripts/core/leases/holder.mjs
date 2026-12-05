import { basename, dirname, isAbsolute } from "node:path";

const ROOT_SESSION_FOLDER = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/u;

export function rootSessionOf(sessionFile) {
  if (typeof sessionFile !== "string" || !isAbsolute(sessionFile)) return null;
  return ROOT_SESSION_FOLDER.exec(basename(dirname(sessionFile)))?.[1] ?? null;
}

export function holderOf(session) {
  const root = session.parentId ?? session.id;
  return Object.freeze({ holder: root, sessionId: session.id, client: session.client ?? "unknown", leasesForItself: session.agentKind === "main" });
}

export const sameHolder = (record, holder) => record.session_id === holder.holder;
