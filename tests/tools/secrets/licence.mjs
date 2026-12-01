export const ADMITTED = Object.freeze(["MIT", "Apache-2.0"]);

export const REFUSED_SOURCES = Object.freeze({
  trufflehog: "AGPL-3.0",
  "secrets-patterns-db": "CC-BY-SA-4.0",
  semgrep: "the Semgrep rules licence",
  "semgrep-rules": "the Semgrep rules licence",
  gitguardian: "proprietary",
  "github-partner-patterns": "proprietary",
});

export class LicenceError extends Error {
  constructor(message) {
    super(message);
    this.name = "LicenceError";
  }
}

export function checkSource({ name, spdx, declared = spdx }) {
  const key = String(name ?? "").toLowerCase();
  if (Object.hasOwn(REFUSED_SOURCES, key)) return { ok: false, reason: `${name} is never bundled (${REFUSED_SOURCES[key]})` };
  if (typeof spdx !== "string" || !ADMITTED.includes(spdx)) return { ok: false, reason: `${name} has the licence "${spdx ?? "unknown"}"; only ${ADMITTED.join(" and ")} are admitted` };
  if (declared !== spdx) return { ok: false, reason: `${name} declares ${declared} but its repository holds ${spdx}` };
  return { ok: true, reason: null };
}

export function requireAdmitted(source) {
  const verdict = checkSource(source);
  if (!verdict.ok) throw new LicenceError(verdict.reason);
}
