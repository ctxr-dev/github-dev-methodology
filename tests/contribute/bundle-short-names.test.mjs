import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const LENGTHS = Object.freeze({ 2: "ab", 3: "abc", 4: "acme", 5: "acmex", 6: "acmexy", 8: "acmecorp" });
const OTHER = Object.freeze({ home: "/Users/zz", user: "zz" });
const viaRepository = (name, text) => buildBundle({ failing: { command: "x", output: text } }, { who: OTHER, hide: [name] }).failing.output;
const viaUser = (name, text) => buildBundle({ failing: { command: "x", output: text } }, { who: { home: "/Users/zz", user: name }, hide: [] }).failing.output;

test("a repository name of any length is hidden alone, with a hyphen, a dot or a slash next to it, as a user name is", () => {
  for (const [length, name] of Object.entries(LENGTHS)) {
    for (const form of [`${name}`, `${name}-prod`, `cli-${name}`, `${name}.js`, `at ${name}:12`]) {
      const text = `> ${form} <`;
      assert.equal(viaRepository(name, text).includes(name), false, `repository, ${length} characters: ${form}`);
      assert.equal(viaUser(name, text).includes(name), false, `user, ${length} characters: ${form}`);
    }
  }
});

test("a repository name of two to five characters is kept when a letter, a digit or an underscore touches it, as a user name is", () => {
  for (const [length, name] of Object.entries(LENGTHS).filter(([length]) => Number(length) <= 5)) {
    for (const form of [`${name}2`, `${name}_x`, `x${name}`, `${name}s`, `9${name}`, `_${name}`]) {
      const text = `> ${form} <`;
      assert.equal(viaRepository(name, text), text, `repository, ${length} characters: ${form}`);
      assert.equal(viaUser(name, text), text, `user, ${length} characters: ${form}`);
    }
  }
});

test("the repository path and the user path leave the same words visible around a name of any length", () => {
  const shown = (output) => output.replaceAll("<name>", "~").replaceAll("<user>", "~");
  for (const name of Object.values(LENGTHS)) {
    const line = "go going ago go2 go_x go-x go.x".replaceAll("go", name);
    assert.equal(shown(viaRepository(name, line)), shown(viaUser(name, line)), name);
  }
});

test("a repository name of one character is not hidden, which is also the rule for a user name", () => {
  assert.equal(viaRepository("a", "a b a-c"), "a b a-c");
  assert.equal(viaUser("a", "a b a-c"), "a b a-c");
});

test("a short repository name does not hide the common words that only contain it", () => {
  assert.equal(viaRepository("go", "going to ago, go2 and go_x"), "going to ago, go2 and go_x");
  assert.equal(viaRepository("go", "go-to and go"), "<name>-to and <name>");
});

test("a short repository name is hidden in capitals and in mixed case too", () => {
  assert.equal(viaRepository("acme", "ACME-prod and Acme and ACME2"), "<name>-prod and <name> and ACME2");
});
