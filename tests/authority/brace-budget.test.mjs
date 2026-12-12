import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { productionRegistry, staticGuardPatterns } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { MAX_ALTERNATIVES, MAX_BRACE_TEXT, expandBraces } from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";
import { withPermissions } from "./lib/decide-kit.mjs";
import { buildHome, wiredContext } from "./lib/home-kit.mjs";

const patterns = staticGuardPatterns(await productionRegistry());
const options = (count) => Array.from({ length: count }, (_, i) => `o${i}`).join(",");

async function judge(t, text) {
  const home = buildHome();
  t.after(() => home.remove());
  const context = wiredContext(home, { client: "claude", cap: {}, patterns, permissions: withPermissions("never"), setUp: true, lease: { branch: "feat/x" } });
  return decide(text.replaceAll("<account>", home.account), context);
}

test("a brace expansion over the alternative limit gives no list, not a cut one", () => {
  assert.equal(expandBraces("{a,b}".repeat(12)), null);
  assert.equal(expandBraces(`x/{${options(MAX_ALTERNATIVES + 1)}}`), null);
  assert.equal(expandBraces(`x/{${options(MAX_ALTERNATIVES)}}`).length, MAX_ALTERNATIVES);
});

test("a brace expansion of text over the text limit gives no list", () => {
  assert.equal(expandBraces(`${"a".repeat(MAX_BRACE_TEXT)}{b,c}`), null);
  assert.equal(expandBraces(`${"{a,".repeat(MAX_BRACE_TEXT)}${"}".repeat(MAX_BRACE_TEXT)}`), null);
});

test("a protected file behind more alternatives than the limit is not allowed", async (t) => {
  const hidden = await judge(t, `echo x >> <account>/{${options(300)},.zshenv}`);
  assert.notEqual(hidden.decision, "allow");
  assert.equal(hidden.rule, "write-argument-unresolved");
  const plain = await judge(t, "echo x >> <account>/.zshenv");
  assert.notEqual(plain.decision, "allow");
});

test("nested brace text in a call is answered without allowing it and inside a second", async (t) => {
  const started = Date.now();
  const verdict = await judge(t, `echo x > <account>/${"{a,".repeat(1500)}${"}".repeat(1500)} ; git push origin x`);
  assert.notEqual(verdict.decision, "allow");
  assert.ok(Date.now() - started < 1000, `answered in ${Date.now() - started} ms`);
});
