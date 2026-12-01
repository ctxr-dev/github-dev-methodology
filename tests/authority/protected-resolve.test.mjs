import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { resolveTargets } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-resolve.mjs";
import { createPhysical, nativeRealpath } from "../../plugins/calmer/skills/calmer/scripts/core/authority/resolve-path.mjs";
import { tokenize } from "../../plugins/calmer/skills/calmer/scripts/core/authority/tokenize.mjs";

const HOMES = { root: "/var/root", bob: "/Users/bob" };
const envOf = (extra = {}) => ({ account: "/h", calmerHome: "/h/.calmer", cwd: "/h/work/repo", physical: createPhysical((path) => path), homeOf: (name) => HOMES[name] ?? null, ...extra });
const wordOf = (text) => tokenize(text).segments[0].words.at(-1);
const paths = (text, env = envOf()) => resolveTargets(wordOf(`x ${text}`), env).flatMap((target) => (target.kind === "path" ? target.alternatives.map((alt) => `/${alt.components.join("/")}`) : [`?${target.why}`]));

test("home forms expand to the account folder and $CALMER_HOME to the Calmer home", () => {
  for (const text of ["~/.calmer/x", "$HOME/.calmer/x", "${HOME}/.calmer/x", '"$HOME"/.calmer/x', '"${HOME}/.calmer/x"', "$CALMER_HOME/x"]) assert.ok(paths(text).includes("/h/.calmer/x"), text);
  assert.ok(paths("~").includes("/h"));
  assert.ok(paths("~+/src").includes("/h/work/repo/src"));
  assert.ok(paths("~bob/x").includes("/Users/bob/x"));
});

test("a single-quoted variable is text and a quoted tilde is not expanded", () => {
  assert.deepEqual(paths("'$HOME'/x"), ["/h/work/repo/$HOME/x"]);
  assert.deepEqual(paths('"~/x"'), ["/h/work/repo/~/x"]);
});

test("a variable, a substitution, a backtick and an unknown tilde name cannot be resolved", () => {
  for (const [text, why] of [["$X/a", "variable"], ["${X:-y}", "substitution"], ["$(pwd)/a", "substitution"], ["`pwd`/a", "substitution"], ["~nobody/x", "tilde"], ["~-/x", "tilde"], ["~1", "tilde"]]) {
    assert.ok(paths(text).includes(`?${why}`), text);
  }
  assert.ok(!paths("$PWD/a").some((path) => path.startsWith("/h")));
});

test("each part after a cluster letter, an equals sign, a colon or a comma is a word", () => {
  assert.ok(paths("-od$HOME").includes("/h"));
  assert.ok(paths("--directory=$HOME").includes("/h"));
  assert.ok(paths("DESTDIR=$HOME").includes("/h"));
  assert.ok(paths('"$HOME:/h"').includes("/h"));
  assert.ok(paths("~:/h").includes("/h"));
  assert.ok(paths("a=b,c:~/.calmer").includes("/h/.calmer"));
  assert.ok(paths("-C~/.calmer").includes("/h/.calmer"));
  assert.ok(paths("$HOME:$HOME/.calmer").includes("/h/.calmer"));
});

test("a word that starts with a dash is not a path by itself", () => {
  assert.deepEqual(paths("-rf"), ["/h/work/repo/rf", "/h/work/repo/f"]);
  assert.ok(!paths("-rf").includes("/h/work/repo/-rf"));
});

test("relative words resolve against the working folder and a dot dot walks up", () => {
  assert.deepEqual(paths("src/a.ts"), ["/h/work/repo/src/a.ts"]);
  assert.deepEqual(paths("../x"), ["/h/work/x"]);
  assert.deepEqual(paths("./a/../b"), ["/h/work/repo/b"]);
  assert.deepEqual(paths("src", envOf({ cwd: null })), ["?relative"]);
  assert.ok(paths("/abs/x", envOf({ cwd: null })).includes("/abs/x"));
});

test("an unquoted glob is a pattern and a quoted one is a literal", () => {
  const found = resolveTargets(wordOf("x ~/.calm*"), envOf());
  assert.deepEqual(found.map((target) => target.alternatives.map((alt) => [alt.pattern, alt.components.join("/")])), [[[true, "h/.calm*"]]]);
  const quoted = resolveTargets(wordOf("x '/h/.calm*'"), envOf());
  assert.equal(quoted[0].alternatives[0].pattern, false);
  assert.equal(quoted[0].alternatives[0].components.join("/"), "h/.calm*");
  const escaped = resolveTargets(wordOf("x /h/\\*"), envOf());
  assert.equal(escaped[0].alternatives[0].pattern, false);
});

test("brace alternatives are expanded and a sequence becomes a pattern", () => {
  assert.deepEqual(paths("~/.calm{e,x}r"), ["/h/.calmer", "/h/.calmxr"]);
  const sequence = resolveTargets(wordOf("x ~/f{1..3}"), envOf());
  assert.equal(sequence[0].alternatives[0].pattern, true);
});

test("a dot dot after a glob cannot be resolved", () => {
  assert.deepEqual(paths("~/.calmer/st*/.."), ["?dotdot"]);
});

test("a process substitution names no path, because the command inside it is a unit of its own", () => {
  assert.deepEqual(resolveTargets(wordOf("diff a <(ls)"), envOf()), []);
});

test("a plain string takes its tilde and its home variable and nothing else", () => {
  const env = envOf();
  const at = (raw) => resolveTargets({ raw, plain: true }, env).flatMap((target) => (target.kind === "path" ? target.alternatives.map((alt) => alt.components.join("/")) : [`?${target.why}`]));
  assert.deepEqual(at("~/.calmer/x"), ["h/.calmer/x"]);
  assert.deepEqual(at("*"), ["h/work/repo/*"]);
  assert.equal(resolveTargets({ raw: "*", plain: true }, env)[0].alternatives[0].pattern, false);
  assert.deepEqual(at("${os.homedir()}/x"), ["?substitution"]);
  assert.deepEqual(at("-x"), ["h/work/repo/-x", "h/work/repo/x"]);
});

test("a symlink alias, a double dot and a new file cannot hide a target", (t) => {
  const root = tmpDir(t);
  mkdirSync(join(root, "home", ".calmer"), { recursive: true });
  symlinkSync(join(root, "home"), join(root, "alias"));
  const env = envOf({ account: join(root, "home"), calmerHome: join(root, "home", ".calmer"), cwd: root, physical: createPhysical(nativeRealpath) });
  assert.ok(paths("alias/.calmer/new/config.json", env).includes(join(root, "home", ".calmer", "new", "config.json")));
  assert.ok(paths("alias/../alias/.calmer", env).includes(join(root, "home", ".calmer")));
});
