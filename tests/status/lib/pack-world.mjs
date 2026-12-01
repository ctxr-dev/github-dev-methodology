import { load } from "./paths.mjs";

const { createContextPack } = await load("core/context/pack.mjs");

export const PERMISSIONS = {
  octo: { permission: "admin", role_name: "admin" },
  writer: { permission: "write", role_name: "write" },
  maintainer: { permission: "write", role_name: "maintain" },
  reader: { permission: "read", role_name: "read" },
  triager: { permission: "read", role_name: "triage" },
  legacy: { permission: "write" },
};

export const issue = (number, { body = "", author = { login: "octo", association: "MEMBER" }, parent = null, blockers = [], title = `Issue ${number}` } = {}) => ({
  number, url: `https://github.com/acme/widgets/issues/${number}`, title, state: "OPEN", body, kind: "feature", labels: [], author, parent, blockers,
});

export const ACCEPTANCE = [
  "## Why", "", "The export drops the last row.", "",
  "## Acceptance", "",
  "- [ ] `npm test` -> exits 0",
  "- [ ] UNCHANGED: `npm run lint` -> green on base",
  "",
  "#### Scenario: The last row is kept",
  "",
  "- **GIVEN** a file with three rows",
  "- **WHEN** it is exported",
  "- **THEN** the export has three rows",
  "",
  "#### Scenario: Unchanged output for one row",
  "",
  "- **GIVEN** a file with one row",
  "- **WHEN** it is exported",
  "- **THEN** the export is the same as before",
  "",
].join("\n");

export function makeWorld({ issues = [], comments = {}, permissions = PERMISSIONS, config = {}, reviewers = {}, files = {} } = {}) {
  const byNumber = new Map(issues.map((item) => [item.number, item]));
  const calls = { get: [], comments: [], permission: [], read: [] };
  const workItems = {
    get: async (number) => { calls.get.push(number); return byNumber.get(number) ?? null; },
    comments: async (number) => { calls.comments.push(number); return comments[number] ?? []; },
  };
  const permissionOf = async (login) => {
    calls.permission.push(login);
    if (!Object.hasOwn(permissions, login)) throw new Error("the permission read failed");
    return permissions[login];
  };
  const values = { "tracker.kind": "github", "review.reviewers": reviewers, ...config };
  const readFile = (path) => {
    calls.read.push(path);
    if (!Object.hasOwn(files, path)) throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
    return files[path];
  };
  const pack = createContextPack({ config: (key) => values[key], workItems, permissionOf, readFile });
  return { pack, calls, workItems, permissionOf, values };
}

export const text = (lines) => (lines ?? []).join("\n");
