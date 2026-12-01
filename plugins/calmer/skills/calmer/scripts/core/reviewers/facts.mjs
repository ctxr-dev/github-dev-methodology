export const TOP = "top";
export const LOWER = "lower";

const words = (text) => String(text ?? "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
const phrase = (text) => ` ${words(text).join(" ")} `;

export const needsPermissionRead = (association) => association === "member" || association === "collaborator";

export function accessOf({ association, permission, isWrite }) {
  if (association === "owner") return { writeAccess: true, unreadable: false };
  if (!needsPermissionRead(association)) return { writeAccess: false, unreadable: false };
  if (permission === undefined || permission === null) return { writeAccess: false, unreadable: true };
  return { writeAccess: isWrite(permission), unreadable: false };
}

export function severityOf(body, severityMap) {
  const firstLine = String(body ?? "").split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  const line = phrase(firstLine);
  const levels = Object.entries(severityMap ?? {}).filter(([label, level]) => words(label).length > 0 && line.includes(phrase(label)) && typeof level === "string").map(([, level]) => level);
  return levels.length > 0 && levels.every((level) => level === LOWER) ? LOWER : TOP;
}

export function threadSeverity({ firstComment, authorKind, severityMap }) {
  if (authorKind !== "bot") return TOP;
  const readable = firstComment !== undefined && firstComment !== null && "editor" in firstComment && "lastEditedAt" in firstComment;
  if (!readable) return TOP;
  const editedByAnother = firstComment.lastEditedAt !== null && (firstComment.editor?.login ?? null) !== (firstComment.author?.login ?? undefined);
  return editedByAnother ? TOP : severityOf(firstComment.body, severityMap);
}

export function requiredRows({ reported, required }) {
  const seen = new Set(reported);
  return required.filter((name) => !seen.has(name)).map((name) => ({ name, required: true, state: "missing", result: null, attempt: null, failureClass: null }));
}

export function pushedAt({ forcePushes, headSha, seen, nowIso }) {
  const push = forcePushes.filter((event) => event.oid === headSha).map((event) => event.at).sort().at(-1);
  if (push !== undefined) return push;
  if (!seen.has(headSha)) seen.set(headSha, nowIso);
  return seen.get(headSha);
}
