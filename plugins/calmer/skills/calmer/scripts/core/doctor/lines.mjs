export const GITHUB_TOKEN_HOST = Object.freeze({ GH_HOST: "github.com" });

export const LEVELS = Object.freeze(["ok", "warn", "fail"]);
export const RANK = Object.freeze({ ok: 0, warn: 1, fail: 2 });

export function line(id, level, message, details) {
  return details === undefined ? { id, level, message } : { id, level, message, details };
}

export const ok = (id, message, details) => line(id, "ok", message, details);
export const warn = (id, message, details) => line(id, "warn", message, details);
export const fail = (id, message, details) => line(id, "fail", message, details);

const isText = (value) => typeof value === "string" && value !== "";

function problemOf(entry) {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return "a line must be an object";
  if (!isText(entry.id)) return "id must be a non-empty string";
  if (!LEVELS.includes(entry.level)) return `level must be one of ${LEVELS.join(", ")}`;
  if (!isText(entry.message)) return "message must be a non-empty string";
  if (entry.details !== undefined && !(Array.isArray(entry.details) && entry.details.every((text) => typeof text === "string"))) return "details must be a list of strings";
  return null;
}

export function normalizeLines(value, source) {
  if (value === null || value === undefined) return [];
  return (Array.isArray(value) ? value : [value]).map((entry) => {
    const problem = problemOf(entry);
    if (problem !== null) return fail(source, `the check ${source} returned a line that is not valid: ${problem}`);
    return line(entry.id, entry.level, entry.message, entry.details);
  });
}

export const worstLevel = (lines) => lines.reduce((worst, entry) => (RANK[entry.level] > RANK[worst] ? entry.level : worst), "ok");
