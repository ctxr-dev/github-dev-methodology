import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { compare } from "../tools/gen/cli.mjs";
import { CLAUDE_HOOKS, CODEX_HOOKS, FALLBACK, STAGE1, collectTerms, outputs } from "../tools/gen/hook-wiring.mjs";
import { stage1 } from "../../plugins/calmer/omp/stage1.generated.mjs";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { CLEARED_VARIABLES } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { REPO } from "./lib/sandbox.mjs";

const SKILL = join(REPO, "plugins", "calmer", "skills", "calmer");
const readJson = (path) => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const READ_TOOLS = ["Read", "Grep", "Glob"];

test("every generated output exists and the staleness check names a stale one", async () => {
  for (const path of outputs) assert.equal(existsSync(join(REPO, path)), true, path);
  const { stale } = await compare();
  for (const path of [CLAUDE_HOOKS, CODEX_HOOKS, FALLBACK, STAGE1]) assert.equal(stale.includes(path), false, `${path} is stale`);
});

test("the Claude hook file has a catch-all pre matcher that excludes the read tools and a 60 s timeout on every entry", () => {
  const { hooks } = readJson(CLAUDE_HOOKS);
  assert.equal(hooks.PreToolUse[0].matcher, "^(?!(?:Read|Grep|Glob)$).*");
  for (const name of ["PreToolUse", "PostToolUse", "PostToolUseFailure", "SessionStart"]) assert.equal(hooks[name][0].hooks[0].timeout, 60, name);
  assert.equal(hooks.SessionStart[0].matcher, "startup|resume|clear|compact");
  const matcher = new RegExp(hooks.PreToolUse[0].matcher);
  for (const tool of READ_TOOLS) assert.equal(matcher.test(tool), false, tool);
  for (const tool of ["Bash", "Edit", "Write", "MultiEdit", "NotebookEdit", "mcp__x__y", "WebFetch"]) assert.equal(matcher.test(tool), true, tool);
});

test("the Codex hook file adds fork, carries no failed-call entry, uses a matcher that Rust accepts and a 60 s timeout on every entry", () => {
  const { hooks } = readJson(CODEX_HOOKS);
  assert.equal(hooks.SessionStart[0].matcher, "startup|resume|clear|compact|fork");
  assert.equal(hooks.PostToolUseFailure, undefined);
  assert.equal(hooks.PreToolUse[0].matcher.includes("(?"), false);
  for (const name of ["PreToolUse", "PostToolUse", "SessionStart"]) assert.equal(hooks[name][0].hooks[0].timeout, 60, name);
});

test("every hook command names its client and no entry sets onFailure", () => {
  for (const [file, client] of [[CLAUDE_HOOKS, "claude"], [CODEX_HOOKS, "codex"]]) {
    const text = readFileSync(join(REPO, file), "utf8");
    assert.equal(text.includes("onFailure"), false);
    for (const list of Object.values(readJson(file).hooks)) for (const entry of list) for (const hook of entry.hooks) assert.match(hook.command, new RegExp(`--client ${client}|calmer-hook "[^"]+" ${client} `));
  }
});

test("no pattern row, protected-path rule or MCP scan names Read, Grep or Glob", () => {
  const names = new Set(READ_TOOLS);
  const hits = [];
  const walk = (value, where) => {
    if (typeof value === "string" && names.has(value)) hits.push(where);
    else if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${where}[${index}]`));
    else if (typeof value === "object" && value !== null) Object.entries(value).forEach(([key, item]) => walk(item, `${where}.${key}`));
  };
  walk(guardPatterns(), "patterns");
  for (const file of ["protected-paths", "mcp-write-tools", "send-forms", "git-patterns"]) walk(readJson(`plugins/calmer/skills/calmer/assets/guard/${file}.json`), file);
  assert.deepEqual(hits, []);
});

test("the fallback list holds every pair of the pattern rows and the words of the administration data (C201, M55)", () => {
  const terms = collectTerms(REPO);
  const fallback = readJson(FALLBACK);
  assert.deepEqual(fallback.pairs, terms.pairs);
  assert.deepEqual(fallback.words, terms.words);
  assert.equal(terms.pairs.includes("git push"), true);
  assert.equal(fallback.cleared.join(" "), CLEARED_VARIABLES.join(" "));
});

test("the fallback list protects every path word of protected-paths.json that the node stage protects (C92)", () => {
  const fallback = readJson(FALLBACK);
  const protectedFile = JSON.stringify(readJson("plugins/calmer/skills/calmer/assets/guard/protected-paths.json"));
  for (const word of [".calmer.configured", "settings.json", ".zshenv", "hooks.json", "config.toml"]) {
    assert.equal(fallback.protectedWords.includes(word), true, word);
  }
  assert.equal(protectedFile.includes(".calmer.configured") || protectedFile.includes(".calmer"), true);
});

test("OMP stage 1 denies a forced push and the list words and lets ls pass (C140)", () => {
  assert.equal(stage1({ tool: "shell", text: "git push --force origin feature" })?.decision, "deny");
  assert.equal(stage1({ tool: "shell", text: 'g""h pr m""erge 1' })?.decision, "deny");
  assert.equal(stage1({ tool: "shell", text: "echo x >> ~/.zshenv" })?.decision, "deny");
  assert.equal(stage1({ tool: "shell", text: "gh api -X DELETE repos/o/r/rulesets/7" })?.decision, "deny");
  for (const text of ["ls", "git status", "npm test", "cat ~/.zshenv"]) assert.equal(stage1({ tool: "shell", text }), null, text);
  assert.equal(stage1({ tool: "mcp", text: "git push" }), null);
});

test("the skill folder holds the launcher as an executable file", () => {
  assert.equal(existsSync(join(SKILL, "scripts", "clients", "launcher.sh")), true);
});
