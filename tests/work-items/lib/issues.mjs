import { COMBINED } from "./bodies.mjs";

export const issue = (number, extra = {}) => ({
  number, id: `I_${number}`, url: `https://github.com/o/r/issues/${number}`, title: `Issue ${number}`, state: "OPEN", body: COMBINED, kind: "feature", labels: [],
  typeName: null, author: { login: "amy", association: "OWNER" }, parent: null, blockers: [], updatedAt: "2026-03-01T00:00:00Z", ...extra,
});

export const children = (parent, count, from = 100) => Array.from({ length: count }, (_, index) => issue(from + index, { parent }));
