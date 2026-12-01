import { rowsOf } from "../registry/rows.mjs";

export const CATEGORIES = Object.freeze([
  Object.freeze({ number: 1, id: "work-split", title: "How work is split", rows: "work-structure" }),
  Object.freeze({ number: 2, id: "task-quality", title: "Writing clear tasks", rows: "task-quality" }),
  Object.freeze({ number: 3, id: "pull-requests", title: "Pull requests", rows: "pull-requests" }),
  Object.freeze({ number: 4, id: "review", title: "Reviews", rows: "review" }),
  Object.freeze({ number: 5, id: "permissions", title: "Permissions and safety", rows: "permissions" }),
  Object.freeze({ number: 6, id: "transparency", title: "Who did what", rows: "transparency" }),
  Object.freeze({ number: 7, id: "work-copies", title: "Separate work copies", rows: "worktrees" }),
]);

export const KEEP_OPTION = Object.freeze({ id: "keep", text: "Keep everything as is" });
export const MORE_OPTION = Object.freeze({ id: "more", text: "More choices" });

export const categoryOf = (id) => CATEGORIES.find((category) => category.id === id);

export function liveCategories(registry, capabilities) {
  const have = new Set(capabilities);
  const rows = [...rowsOf(registry).values()];
  return CATEGORIES.filter((category) => rows.some((row) => row.category === category.rows && row.requires.every((name) => have.has(name))));
}
