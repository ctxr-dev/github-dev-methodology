export const NOW = "2026-12-01T10:00:00.000Z";

export const later = (hours) => new Date(Date.parse(NOW) + hours * 3_600_000).toISOString();

export function row(overrides = {}) {
  return {
    id: "gh.api-options", surface: "gh", kind: "exec", tier: "session", run: ["gh", "api", "--help"], expect: { has: ["--include"] },
    lock: true, files: [], changelog: "https://example.test/changes",
    plain: { what: "Calmer asked gh a question.", affects: "Something could break." }, ...overrides,
  };
}

export const broken = (found, extra = {}) => ({ row: found, status: "broken", detail: `${found.id} failed`, ...extra });
export const passing = (found, version) => ({ row: found, status: "ok", ...(version === undefined ? {} : { version }) });
export const warning = (found, detail = "w") => ({ row: found, status: "warn", detail });
export const loadedOk = (state) => ({ status: "ok", state });
