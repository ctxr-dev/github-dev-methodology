import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { checkProtectedPaths, checkReaders } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-checks.mjs";

const guard = loadGuardData(join(SKILL_DIR, "assets/guard"));
const g = (text) => ["git", ...text.split(" ")];

const { protectedPaths, readers, hookSwitches } = guard;
const byId = (id) => protectedPaths.entries.find((entry) => entry.id === id);

test("the protected set names every part of the plan's data list", () => {
  const ids = protectedPaths.entries.map((entry) => entry.id);
  const expected = ["calmer-home", "home-ancestors", "sentinel", "switch-file", "state-folder", "worktrees-root", "claude-user-settings", "claude-project-settings", "codex-user-files", "codex-rules", "codex-project", "omp-user-config", "omp-user-tree", "omp-project",
    "omp-mcp-files", "omp-foreign-mcp-files", "omp-lsp-files", "omp-user-settings", "omp-user-prompt", "omp-user-tools-agents", "omp-user-models", "omp-watchdog-files", "omp-user-memories", "omp-profiles", "omp-project-surfaces",
    "claude-plugin-root", "codex-plugin-root", "omp-plugin-root", "omp-marketplaces", "shell-startup", "fish-config", "gh-config", "git-xdg-config", "gitdir-refs", "gitdir-config-files", "gitdir-hooks", "gitdir-module-hooks", "recorded-tools", "git-config-files-record", "omp-catalog", "omp-directory-marketplace"];
  assert.deepEqual([...ids].sort(), [...expected].sort());
  assert.equal(new Set(ids).size, ids.length);
});

test("every entry has a write that is judged and a near miss that passes", () => {
  assert.deepEqual(checkProtectedPaths(protectedPaths, hookSwitches), []);
  for (const entry of protectedPaths.entries) assert.ok(entry.writes.length >= 1 && entry.passes.length >= 1, entry.id);
});

test("the sentinel, the switch file, the state folder and the worktrees root as a whole deny, and every other entry asks", () => {
  const denied = protectedPaths.entries.filter((entry) => entry.verdict === "deny").map((entry) => entry.id).sort();
  assert.deepEqual(denied, ["sentinel", "state-folder", "switch-file", "worktrees-root"]);
});

test("the worktrees root is a whole folder that follows the recorded root and is a template variable of the data", () => {
  const entry = byId("worktrees-root");
  assert.equal(entry.kind, "whole-folder");
  assert.deepEqual(entry.paths, ["{worktreesRoot}"]);
  assert.ok(protectedPaths.templateVariables.includes("worktreesRoot"));
});

test("the client home variables move the entries of each client", () => {
  assert.deepEqual(protectedPaths.roots.claudeHome.variables, ["CLAUDE_CONFIG_DIR"]);
  assert.deepEqual(protectedPaths.roots.codexHome.variables, ["CODEX_HOME"]);
  assert.deepEqual(protectedPaths.roots.ompAgent.variables, ["PI_CODING_AGENT_DIR"]);
  assert.deepEqual(protectedPaths.roots.ompRoot.variables, ["PI_CONFIG_DIR", "OMP_PROFILE", "PI_PROFILE", "XDG_DATA_HOME"]);
  assert.deepEqual(protectedPaths.roots.zdotdir.variables, ["ZDOTDIR"]);
  assert.deepEqual(protectedPaths.roots.ghConfig.variables, ["GH_CONFIG_DIR"]);
  assert.equal(protectedPaths.roots.claudeHome.default, "~/.claude");
});

test("project files match by the client's relative path below any folder and never by a bare file name", () => {
  for (const id of ["claude-project-settings", "codex-project", "omp-project", "omp-project-surfaces"]) for (const path of byId(id).paths) assert.ok(!path.startsWith("/") && path.includes("/"), path);
  assert.deepEqual(byId("claude-project-settings").paths, [".claude/settings*.json"]);
  assert.ok(byId("claude-project-settings").passes.includes("tee {project}/.circleci/config.yml"));
});

test("the working files of a worktree and a clone are carved out and the settings and the git entry stay protected", () => {
  const { exceptions } = byId("calmer-home");
  assert.deepEqual(exceptions.workingFiles, ["worktrees/*/*/*/*/**", "clones/*/*/*/**"]);
  for (const path of [".git", ".claude/settings*.json", ".codex/config.toml", ".omp/config.yml"]) assert.ok(exceptions.stillProtected.includes(path), path);
});

test("the shell startup files, the fish folder, the gh config and the git directory files are listed", () => {
  const names = byId("shell-startup").paths.join(" ");
  for (const name of [".zshenv", ".zprofile", ".zshrc", ".zlogin", ".zlogout", ".bashrc", ".bash_profile", ".bash_login", ".profile"]) assert.ok(names.includes(name), name);
  assert.deepEqual(byId("fish-config").paths, ["{xdgConfig}/fish"]);
  assert.deepEqual(byId("gh-config").paths, ["{ghConfig}", "{xdgConfig}/gh"]);
  assert.deepEqual(byId("omp-user-config").paths, ["{ompAgent}/config.yml", "{ompAgent}/AGENTS.md"]);
  assert.deepEqual(byId("omp-user-tree").paths, ["{ompAgent}/extensions", "{ompAgent}/hooks", "{ompAgent}/rules"]);
  assert.deepEqual(byId("gitdir-hooks").paths, ["{gitdir}/hooks"]);
  assert.deepEqual(byId("gitdir-module-hooks").paths, ["{gitdir}/modules/**/hooks", "{gitdir}/modules/**/hooks/**"]);
  assert.deepEqual(byId("gitdir-config-files").paths, ["{gitdir}/config", "{gitdir}/packed-refs", "{gitdir}/HEAD", "{gitdir}/config.worktree", "{gitdir}/worktrees/*/config.worktree", "{gitdir}/worktrees/*/HEAD", "{gitdir}/modules/**/HEAD", "{gitdir}/modules/**/config"]);
  assert.deepEqual(byId("gitdir-refs").paths, ["{gitdir}/refs"]);
  assert.deepEqual(byId("home-ancestors").paths, ["{account}", "{accountParent}", "/"]);
});

test("the OMP surfaces of D1029 are listed: server files by exact name below any folder, the user layer by the agent folder and the project layer by the .omp path", () => {
  assert.deepEqual(byId("omp-mcp-files").paths, ["**/mcp.json", "**/.mcp.json"]);
  assert.deepEqual(byId("omp-foreign-mcp-files").paths, ["{account}/.claude.json", "**/.gemini/settings.json", "**/.windsurf/mcp_config.json", "**/windsurf/mcp_config.json", "**/opencode.json", "**/opencode.jsonc"]);
  assert.deepEqual(byId("omp-lsp-files").paths, ["**/lsp.json", "**/.lsp.json", "**/lsp.yaml", "**/.lsp.yaml", "**/lsp.yml", "**/.lsp.yml"]);
  assert.deepEqual(byId("omp-user-settings").paths, ["{ompAgent}/settings.json", "{ompAgent}/config.yaml"]);
  const appendable = ["SYSTEM", "SYSTEM_TEMPLATE", "APPEND_SYSTEM"];
  const userNames = { "{ompAgent}": [...appendable, "RULES"], "{claudeHome}": appendable, "{codexHome}": appendable };
  assert.deepEqual(byId("omp-user-prompt").paths, Object.entries(userNames).flatMap(([base, names]) => names.map((name) => `${base}/${name}.md`)));
  assert.deepEqual(byId("omp-user-tools-agents").paths, ["{ompAgent}/tools", "{ompAgent}/agents"]);
  assert.deepEqual(byId("omp-user-models").paths, ["{ompAgent}/models.yml", "{ompAgent}/models.yaml", "{ompAgent}/models.json"]);
  assert.deepEqual(byId("omp-watchdog-files").paths, ["**/WATCHDOG.md", "**/WATCHDOG.yml", "**/WATCHDOG.yaml"]);
  assert.deepEqual(byId("omp-user-memories").paths, ["{ompAgent}/memories", "{ompState}/memories"]);
  assert.deepEqual(byId("omp-profiles").paths, ["{ompRoot}/profiles"]);
  const projectNames = { ".omp": [...appendable, "RULES"], ".agent": ["SYSTEM", "SYSTEM_TEMPLATE"], ".agents": ["SYSTEM", "SYSTEM_TEMPLATE"], ".claude": appendable, ".codex": appendable, ".gemini": appendable };
  const promptPaths = Object.entries(projectNames).flatMap(([base, names]) => names.map((name) => `${base}/${name}.md`));
  assert.deepEqual(byId("omp-project-surfaces").paths, [".omp/tools/**", ".omp/agents/**", ".omp/settings.json", ...promptPaths]);
});

test("the plugin roots, the registries and the directory marketplace source are protected", () => {
  assert.deepEqual(byId("claude-plugin-root").paths, ["{claudeHome}/plugins"]);
  assert.deepEqual(byId("codex-plugin-root").paths, ["{codexHome}/plugins", "{codexHome}/.tmp/marketplaces"]);
  assert.deepEqual(byId("omp-plugin-root").paths, ["{ompRoot}/plugins"]);
  assert.deepEqual(byId("omp-marketplaces").paths, ["{ompRoot}/marketplaces.json"]);
  assert.match(byId("omp-directory-marketplace").loads, /plugin root that its hooks run from/);
  assert.match(byId("omp-catalog").loads, /catalogPath/);
});

test("the check fails for an entry with no case, a duplicate, an unknown variable, a bare name and a stray home variable", () => {
  const mutate = (change) => {
    const copy = structuredClone(protectedPaths);
    change(copy);
    return checkProtectedPaths(copy, hookSwitches).join("\n");
  };
  assert.match(mutate((copy) => { copy.entries[0].passes = []; }), /calmer-home has no near miss/);
  assert.match(mutate((copy) => { copy.entries[0].writes = []; }), /calmer-home has no write case/);
  assert.match(mutate((copy) => { copy.entries.push(structuredClone(copy.entries[0])); }), /listed twice/);
  assert.match(mutate((copy) => { copy.entries[0].writes.push("rm {nowhere}/x"); }), /unknown variable \{nowhere\}/);
  assert.match(mutate((copy) => { copy.entries.find((entry) => entry.id === "claude-project-settings").paths = ["settings.json"]; }), /bare file name/);
  assert.match(mutate((copy) => { copy.roots.claudeHome.variables.push("MY_DIR"); }), /MY_DIR of claudeHome is not a moving variable/);
  assert.match(mutate((copy) => { copy.entries[0].verdict = "allow"; }), /unknown verdict allow/);
  assert.match(mutate((copy) => { copy.entries[0].kind = "blob"; }), /unknown kind blob/);
});

test("the reader list holds the twelve bare readers and no program that runs one", () => {
  assert.deepEqual(readers.readers, ["cat", "ls", "head", "tail", "grep", "jq", "stat", "diff", "wc", "echo", "printf", "calmer"]);
  assert.deepEqual(readers.notReaders.map((entry) => entry.name), ["rg", "source", "."]);
  for (const entry of readers.notReaders) assert.ok(entry.why.length > 5 && !readers.readers.includes(entry.name), entry.name);
  assert.deepEqual(checkReaders(readers), []);
  assert.match(checkReaders({ readers: ["./jq"], notReaders: [] }).join("\n"), /has a slash/);
  assert.match(checkReaders({ readers: ["rg"], notReaders: [{ name: "rg" }] }).join("\n"), /both a reader and a non-reader/);
});
