import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { checkPrivateStrings, normalize } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/private-strings.mjs";
import { put, world } from "./lib/checks-world.mjs";

const kinds = (ports, text) => checkPrivateStrings(ports, [{ place: "diff", text }]).hits.map((hit) => hit.kind);
const seedRepository = (home, owner, repo) => put(join(home, "repos", "github.com", owner, repo, "marker"), "");
const PAIRS = Object.freeze([["a", "b"], ["cd", "ef"], ["acme", "core"], ["acmecorp", "payroll"]]);
const SPELLINGS = Object.freeze(["\\", "\\\\", "\\/", "%2F", "%2f", "%5C", "%5c", "%2F%2F"]);

test("a private owner and repository pair is found when the text spells the slash as a backslash or a percent escape, at every length", (t) => {
  const w = world(t);
  for (const [owner, repo] of PAIRS) seedRepository(w.home, owner, repo);
  for (const [owner, repo] of PAIRS) {
    for (const spelling of SPELLINGS) {
      assert.equal(kinds(w.ports, `see ${owner}${spelling}${repo} now`).includes("repository"), true, `${owner}${spelling}${repo}`);
    }
    assert.equal(kinds(w.ports, `https://host.example.test/api/${owner}%2F${repo}/pulls`).includes("repository"), true, `${owner} in a path`);
  }
});

test("the pair with the plain slash is still found and a different pair with a backslash or an escape is not", (t) => {
  const w = world(t);
  seedRepository(w.home, "cd", "ef");
  assert.deepEqual(kinds(w.ports, "cd/ef"), ["repository"]);
  for (const other of ["cd\\eg", "cx%2Fef", "ef\\cd", "cd%2F", "cd\\", "\\ef", "cd\\\\ef2", "cd.ef", "cd-ef", "cd ef"]) assert.deepEqual(kinds(w.ports, `see ${other}`), [], other);
});

test("a backslash or an escape that is not between two names changes nothing in a clean text", (t) => {
  const w = world(t);
  seedRepository(w.home, "cd", "ef");
  for (const text of ["line one\\nline two", "100%25 done", "a\\tb", "regex \\d+ and \\w", "C:\\work\\project"]) assert.deepEqual(kinds(w.ports, text), [], text);
});

test("the fold turns every spelling of a slash into one slash and leaves the rest", () => {
  for (const spelling of SPELLINGS) assert.equal(normalize(`Owner${spelling}Repo`), "owner/repo", spelling);
  assert.equal(normalize("a%20b 50%"), "a%20b 50%");
});
