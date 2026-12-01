import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LOG_LIMIT = 5;
const TITLE_CAP = 160;
const FIELD = "\t";
const CHANGELOG = "CHANGELOG.md";

function logHits(git, path, term) {
  const done = git.run(path, ["log", "--all", "-i", "--fixed-strings", `--grep=${term}`, `-n${LOG_LIMIT}`, `--format=%h%x09%s`]);
  if (done.status !== 0) throw new Error("calmer: git could not read the history of the local copy");
  return done.stdout.split("\n").filter((row) => row !== "").map((row) => ({ kind: "log", number: null, title: row.slice(row.indexOf(FIELD) + 1).slice(0, TITLE_CAP), url: null, state: "merged" }));
}

function changelogHits(path, term) {
  const file = join(path, CHANGELOG);
  if (!existsSync(file)) return [];
  const wanted = term.toLowerCase();
  return readFileSync(file, "utf8").split("\n").filter((row) => row.toLowerCase().includes(wanted)).slice(0, LOG_LIMIT).map((row) => ({ kind: "changelog", number: null, title: row.trim().slice(0, TITLE_CAP), url: null, state: "merged" }));
}

export function cloneHistory({ git, path }) {
  return { search: (terms) => terms.flatMap((term) => [...logHits(git, path, term), ...changelogHits(path, term)]) };
}
