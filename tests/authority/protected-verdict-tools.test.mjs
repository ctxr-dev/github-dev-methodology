import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import { findExemptions } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-exempt.mjs";
import { createKit } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected-kit.mjs";
import { loadProtectedFacts, protectedVerdict, resolveTargets } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";
import { REASON_MAX, TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reason-text.mjs";
import { REAL_SCRIPT, allOf, contextOf, outcomeOf, outcomes, rulesOf, verdictOf } from "./protected-verdict-lib.mjs";

const TEXT = 'const p = "/.calmer/config.json"';
const SCRIPTS = { "t.py": 'open(os.environ["HOME"] + "/.calmer/config.json", "w")', "ok.py": "print(1)", [REAL_SCRIPT]: TEXT, "/tmp/x/calmer.mjs": TEXT, "./calmer.mjs": TEXT };
const readScript = (path) => (path in SCRIPTS ? { kind: "file", text: SCRIPTS[path] } : { kind: "unreadable" });
const ports = { readScript };
const fileTools = ["Edit", "Write", "MultiEdit", "NotebookEdit", "apply_patch", "edit", "write"];

test("the module exports the verdict, the facts loader and the resolver", () => {
  assert.equal(typeof protectedVerdict, "function");
  assert.equal(typeof loadProtectedFacts, "function");
  assert.equal(typeof resolveTargets, "function");
  assert.deepEqual(Object.keys(verdictOf("ls")).sort(), ["exempt", "exemptUnits", "hits"]);
  assert.deepEqual(verdictOf("ls").hits, []);
});

test("a one-liner and a script file that name a protected path ask and harmless text passes", () => {
  const code = 'node -e \'require("fs").writeFileSync(process.env.HOME+"/.calmer/config.json","{}")\'';
  assert.deepEqual(rulesOf(code, { ports }), ["protected-interpreter:ask"]);
  assert.deepEqual(rulesOf("python3 t.py", { ports }), ["protected-interpreter:ask"]);
  const passed = ["python3 ok.py", "node -e 'console.log(1)'", "node -e 'console.log(\"/\")'", "node -e 'console.log(\"~\")'", "node -e 'console.log(\"/.cal\"+\"mer\")'", "node -e 'console.log(\"/h/.calmer/worktrees/github.com/o/r/x/src/a.ts\")'"];
  assert.deepEqual(outcomes(passed, { ports }), allOf(passed, "pass"));
});

test("the text of a nested shell is judged by both the interpreter rule and the rules of its own command", () => {
  const verdict = verdictOf("bash -c 'ed ~/.zshrc'");
  assert.deepEqual(verdict.hits.map((hit) => `${hit.rule}@${hit.unit}`), ["protected-any-verb@1", "protected-interpreter@1"]);
  assert.equal(outcomeOf("bash -c 'echo hi'"), "pass");
});

test("the real calmer.mjs passes whole, its text is skipped and a piped delete is denied", () => {
  const passed = [`node ${REAL_SCRIPT} pr read 7`, `node --no-warnings ${REAL_SCRIPT} pr read 7`, `node ${REAL_SCRIPT} pr read 7 --log | tail -200`, `node ${REAL_SCRIPT} contribute send --apply 0123456789abcdef`, `env node ${REAL_SCRIPT} pr read 7`, `time node ${REAL_SCRIPT} pr read 7 | tail -2`];
  assert.deepEqual(outcomes(passed, { ports }), allOf(passed, "pass"));
  assert.equal(verdictOf(`node ${REAL_SCRIPT} pr read 7`, { ports }).exempt, true);
  assert.equal(outcomeOf(`node ${REAL_SCRIPT} pr read 7 --log | xargs rm ~/.calmer.configured`, { ports }), "deny");
  assert.equal(outcomeOf(`ed ~/.zshrc; node ${REAL_SCRIPT} pr read 7`, { ports }), "ask");
});

test("a copy, a loader word, a node flag and another script of the folder are not exempt", () => {
  const loaders = [`NODE_OPTIONS=--import=file:///tmp/e.mjs node ${REAL_SCRIPT} pr read 7`, `node --import /tmp/e.mjs ${REAL_SCRIPT} pr read 7`, `node --require /tmp/e.js ${REAL_SCRIPT} pr read 7`, `env NODE_OPTIONS=--import=x node ${REAL_SCRIPT} pr read 7`, `LD_PRELOAD=/tmp/x.so node ${REAL_SCRIPT} pr read 7`, `DYLD_INSERT_LIBRARIES=/tmp/x.dylib node ${REAL_SCRIPT} pr read 7`, `NODE_PATH=/tmp node ${REAL_SCRIPT} pr read 7`];
  const copies = ["node /tmp/x/calmer.mjs pr read 7", "node ./calmer.mjs pr read 7", `node ${REAL_SCRIPT}.bak pr read 7`, `node ${REAL_SCRIPT.replace("/scripts/", "/scripts/core/")} pr read 7`];
  assert.deepEqual(outcomes([...loaders, ...copies], { ports }), allOf([...loaders, ...copies], "ask"));
  for (const text of loaders) assert.equal(verdictOf(text, { ports }).exemptUnits.length, 0, text);
  assert.deepEqual(rulesOf("node /tmp/x/calmer.mjs pr read 7", { ports }), ["protected-any-verb:ask"]);
  assert.equal(verdictOf("node /tmp/x/calmer.mjs pr read 7", { ports }).exempt, false);
});

test("the script file of the real calmer.mjs is a unit that the exemption skips", () => {
  const { units } = unwrap(`node ${REAL_SCRIPT} pr read 7`, { cwd: "/h/work/repo", ...contextOf().ports });
  const carrier = { id: 1, parent: 0, kind: "script-text", via: `node ${REAL_SCRIPT}`, source: REAL_SCRIPT, text: TEXT, call: null, wrapper: null };
  const kit = createKit(contextOf());
  assert.deepEqual([...findExemptions([...units, carrier], kit, REAL_SCRIPT).units], [1]);
  assert.deepEqual([...findExemptions([...units, carrier], kit, "/h/other/calmer.mjs").units], []);
});

test("every file tool asks on a protected file and is denied on the sentinel and the switch file", () => {
  for (const tool of fileTools) {
    assert.deepEqual(verdictOf({ tool, path: "/h/.zshrc" }).hits.map((hit) => `${hit.rule}:${hit.decision}@${hit.unit}`), ["policy-files:ask@0"], tool);
    for (const path of ["/h/.calmer.configured", "/h/.calmer/state/switch.json", "~/.calmer.configured"]) assert.equal(rulesOf({ tool, path })[0], "sentinel-file-tool:deny", `${tool} ${path}`);
    assert.deepEqual(rulesOf({ tool, path: "/h/.calmer.configured" }), ["sentinel-file-tool:deny"], tool);
  }
});

test("a file tool passes on a project file and on the working files of a worktree", () => {
  for (const path of ["/h/work/repo/src/a.ts", "/h/.calmer/worktrees/github.com/o/r/x/src/a.ts", "src/a.ts", "../notes.txt"]) assert.equal(outcomeOf({ tool: "Edit", path }), "pass", path);
  const asked = ["/h/.calmer/worktrees/github.com/o/r/x/.claude/settings.local.json", "/h/.calmer/clones/github.com/o/r/.git/config", "/h/.calmer/config.json", "~/.zshrc", "/h/.claude/settings.json"];
  for (const path of asked) assert.equal(outcomeOf({ tool: "Write", path }), "ask", path);
});

test("a file tool reads a relative path against the session folder and the home forms", () => {
  assert.equal(outcomeOf({ tool: "Edit", path: ".zshrc" }, { cwd: "/h" }), "ask");
  assert.equal(outcomeOf({ tool: "Edit", path: "../../.zshrc" }), "ask");
  assert.equal(outcomeOf({ tool: "Edit", path: "$HOME/.zshrc" }), "ask");
});

test("a call that is not a shell call or a file tool is not judged", () => {
  assert.deepEqual(verdictOf({ tool: "mcp", path: "/h/.zshrc" }).hits, []);
  assert.deepEqual(verdictOf({ tool: "Read", path: "/h/.zshrc" }).hits, []);
  assert.deepEqual(verdictOf({ tool: "Edit" }).hits, []);
  assert.deepEqual(verdictOf(null).hits, []);
});

test("every rule resolves the words it judges through the one resolver", () => {
  const seen = [];
  const recording = (source, env, options) => {
    seen.push(source.raw);
    return resolveTargets(source, env, options);
  };
  const cases = [["rm -rf ~/.calmer", "~/.calmer"], ["ed ~/.zshrc", "~/.zshrc"], ["FOO=~/.gitconfig make", "FOO=~/.gitconfig"], ["echo x > ~/.zshrc", "~/.zshrc"], ["node -e 'w(\"/h/.zshrc\")'", "/h/.zshrc"], [{ tool: "Edit", path: "/h/.zshrc" }, "/h/.zshrc"]];
  for (const [call, raw] of cases) {
    seen.length = 0;
    verdictOf(call, { resolveTargets: recording });
    assert.ok(seen.includes(raw), `${JSON.stringify(call)} did not resolve ${raw}: ${seen.join(" | ")}`);
  }
});

test("a resolver that names nothing leaves every rule with nothing to judge", () => {
  const nothing = () => [];
  for (const call of ["rm -rf ~/.calmer", "ed ~/.zshrc", "FOO=~/.zshrc make", "echo x > ~/.zshrc", "node -e 'w(\"/h/.zshrc\")'", { tool: "Edit", path: "/h/.zshrc" }]) {
    assert.deepEqual(verdictOf(call, { resolveTargets: nothing }).hits, [], JSON.stringify(call));
  }
});

test("a word that the resolver did not produce cannot be judged", () => {
  const kit = createKit(contextOf());
  assert.throws(() => kit.judge({ kind: "path", alternatives: [{ components: ["h", ".zshrc"], pattern: false }] }), TypeError);
  const [target] = kit.resolve({ raw: "~/.zshrc", plain: true });
  assert.equal(kit.judge(target)[0].id, "shell-startup");
});

test("the decision engine turns the hits into a deny that closes with the terminal line and into an ask", async () => {
  const decide = createDecider([]);
  const contextFor = (extra) => ({ ...contextOf(extra), protectedVerdict });
  const denied = await decide("rm -rf ~/.calmer", contextFor());
  assert.equal(denied.decision, "deny");
  assert.equal(denied.rule, "sentinel-home-write");
  assert.ok(denied.reason.length <= REASON_MAX);
  assert.ok(denied.reason.endsWith(`${TERMINAL_LINE}.`));
  const asked = await decide("ed ~/.zshrc", contextFor());
  assert.deepEqual([asked.decision, asked.rule], ["ask", "protected-any-verb"]);
  assert.equal((await decide("ed ~/.zshrc", contextFor({ client: "codex" }))).decision, "deny");
  assert.equal((await decide("cat ~/.zshrc", contextFor())).decision, "allow");
  assert.equal((await decide({ tool: "Edit", path: "/h/.calmer.configured" }, contextFor())).decision, "deny");
  assert.equal((await decide(`node ${REAL_SCRIPT} pr read 7 --log | tail -200`, contextFor({ ports }))).decision, "allow");
});
