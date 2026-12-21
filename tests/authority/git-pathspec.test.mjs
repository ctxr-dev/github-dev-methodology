import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { namesAFile, parsePathspec, pathspecsOf, pathspecsReachRoot } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-pathspec.mjs";
import { DYNAMIC_STAR, splitComponents } from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";

const ROOT = "/wt/a";
const HOME = "/home/user";

function reaches(pathspecs, { base = ROOT, fromFile = false, home = HOME } = {}) {
  return pathspecsReachRoot({ pathspecs, fromFile, base, home, roots: [splitComponents(ROOT)], spellingsOf: (absolute) => [splitComponents(resolve(absolute))] });
}

const parsed = (text) => ({ magic: [...parsePathspec(text).magic].sort(), pattern: parsePathspec(text).pattern });
const brace = (value) => ({ value, flags: { brace: true } });

test("parsePathspec reads short magic, long magic and the pattern that follows", () => {
  const plain = { magic: [], pattern: "src/*" };
  assert.deepEqual(parsed("src/*"), plain);
  assert.deepEqual(parsed(":/"), { magic: ["top"], pattern: "" });
  assert.deepEqual(parsed(":/:"), { magic: ["top"], pattern: "" });
  assert.deepEqual(parsed(":/src"), { magic: ["top"], pattern: "src" });
  assert.deepEqual(parsed(":!x"), { magic: ["exclude"], pattern: "x" });
  assert.deepEqual(parsed(":^x"), { magic: ["exclude"], pattern: "x" });
  assert.deepEqual(parsed(":!/x"), { magic: ["exclude", "top"], pattern: "x" });
  assert.deepEqual(parsed(":(top)"), { magic: ["top"], pattern: "" });
  assert.deepEqual(parsed(":(top,glob)**"), { magic: ["glob", "top"], pattern: "**" });
  assert.deepEqual(parsed(":(exclude)x"), { magic: ["exclude"], pattern: "x" });
  assert.deepEqual(parsed(":(attr:foo)*"), { magic: ["attr"], pattern: "*" });
  assert.deepEqual(parsed(":(literal)*"), { magic: ["literal"], pattern: "*" });
  assert.deepEqual(parsed(":(foo)*"), { magic: [], pattern: "*" });
  assert.deepEqual(parsed(":"), { magic: [], pattern: "" });
  assert.deepEqual(parsed("::"), { magic: [], pattern: "" });
  assert.deepEqual(parsed(":.*"), { magic: [], pattern: ".*" });
});

test("namesAFile is false for a pattern whose only characters are wildcards, brackets and separators", () => {
  for (const pattern of ["", "*", "**", "?*", "*?", "*/", "*/*", ".", "./", ".*", ":", "[!x]*", "[^x]*", "*[!x]", "[a-z]*", "[[:alpha:]]*", "[]]*"]) {
    assert.equal(namesAFile(pattern), false, pattern);
  }
  for (const pattern of ["*.js", "src/*", "*e", "\\*", "a", "[", "[a", "{a}", "README*"]) {
    assert.equal(namesAFile(pattern), true, pattern);
  }
});

test("pathspecsOf expands a brace word, skips a word that a shell fills in and holds a brace word that is too large", () => {
  assert.deepEqual(pathspecsOf(["a", { value: "*", flags: {} }]), ["a", "*"]);
  assert.deepEqual(pathspecsOf(["$X", "`ls`", "*$X", "ok"]), ["ok"]);
  assert.deepEqual(pathspecsOf([brace("{*,x}")]), ["*", "x"]);
  assert.deepEqual(pathspecsOf([brace("{1..3}*")]), [`${DYNAMIC_STAR}*`]);
  assert.deepEqual(pathspecsOf([brace(`${"{a,b}".repeat(9)}*`)]), ["*"]);
});

test("pathspecsReachRoot judges a pattern that matches every file of the root", () => {
  for (const pathspecs of [["*"], ["**"], ["?*"], ["[!x]*"], ["."], ["./"], ["*/"], [".*"], [":"], ["::"], [":."], [":*"], [":/"], [":/*"], [":(top)"], [":(top,glob)**"], [":(glob)**/*"], [":(icase)*"], [":(attr:foo)*"], [":(foo)*"], ["src", "*"]]) {
    assert.equal(reaches(pathspecs), true, pathspecs.join(" "));
  }
  for (const pathspecs of [[], ["src"], ["src/*"], ["*.js"], ["**/*.md"], [":(literal)*"], [":(top,literal)*"], [":(top)src"], [":(glob)src/**"], ["\\*"], ["README.md", ":!x"]]) {
    assert.equal(reaches(pathspecs), false, pathspecs.join(" "));
  }
});

test("pathspecsReachRoot adds an implicit dot to an exclude-only set", () => {
  for (const pathspecs of [[":!x"], [":^x"], [":(exclude)x"], [":(exclude)*"], [":!x", ":!y"]]) {
    assert.equal(reaches(pathspecs), true, pathspecs.join(" "));
    assert.equal(reaches(pathspecs, { base: `${ROOT}/sub` }), false, `below the root: ${pathspecs.join(" ")}`);
  }
  assert.equal(reaches([":(top,exclude)x"], { base: `${ROOT}/sub` }), true);
  assert.equal(reaches([":!/x"], { base: `${ROOT}/sub/deep` }), true);
});

test("pathspecsReachRoot from below the root judges only a magic or a path that climbs to the root", () => {
  const climbing = { [`${ROOT}/sub`]: [["../*"], ["*/../.."], ["./../*"]], [`${ROOT}/sub/deep`]: [["../../*"], ["*/../../.."], ["../../.*"]] };
  for (const base of [`${ROOT}/sub`, `${ROOT}/sub/deep`]) {
    for (const pathspecs of [[":(top)"], [":(top)*"], [":(top,glob)**"], [":/*"], ...climbing[base]]) {
      assert.equal(reaches(pathspecs, { base }), true, `${base}: ${pathspecs.join(" ")}`);
    }
    for (const pathspecs of [["*"], ["**"], ["."], [":(glob)**"], [":!x"], [":(top)sub"], [":(top)*.js"], ["../src/*"], ["../../../*"]]) {
      assert.equal(reaches(pathspecs, { base }), false, `${base}: ${pathspecs.join(" ")}`);
    }
  }
});

test("pathspecsReachRoot from outside the root judges an absolute path and a home path of the root", () => {
  assert.equal(reaches(["/wt/a/*"], { base: "/work" }), true);
  assert.equal(reaches(["/wt/a/sub/../*"], { base: "/work" }), true);
  assert.equal(reaches(["/wt/a/src/*"], { base: "/work" }), false);
  assert.equal(reaches(["/wt/ab/*", "/wt/a-other/*", "/wt/*"], { base: "/work" }), false);
  assert.equal(reaches(["~/*"], { base: "/work", home: ROOT }), true);
  assert.equal(reaches(["~/*"], { base: "/work" }), false);
  assert.equal(reaches(["~/*"], { base: "/work", home: undefined }), false);
  assert.equal(reaches([":(top)"], { base: "/work" }), false);
});

test("pathspecsReachRoot reads a pathspec file as reaching the root from the root and from below it, not from outside", () => {
  assert.equal(reaches([], { fromFile: true }), true);
  assert.equal(reaches([], { fromFile: true, base: `${ROOT}/sub` }), true);
  assert.equal(reaches([], { fromFile: true, base: "/work" }), false);
});
