export function holderOf(session) {
  const root = session.parentId ?? session.id;
  return Object.freeze({ holder: root, sessionId: session.id, client: session.client ?? "unknown", leasesForItself: session.agentKind === "main" });
}

export const sameHolder = (record, holder) => record.session_id === holder.holder;
