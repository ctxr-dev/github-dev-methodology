import { test } from "node:test";
import { decideProbes, protectedProbes, runMutants } from "./lib/mutants-b-kit.mjs";

const WORKTREE = "/h/.calmer/worktrees/github.com/o/r/b";
const CLONE = "/h/.calmer/clones/github.com/o/r";
const PATHS = "assets/guard/protected-paths.json";
const tool = (name, path) => ({ tool: name, path });
const ZDOT = { facts: { env: { ZDOTDIR: "/h/zd" } } };
const MOVED = { facts: { env: { CLAUDE_CONFIG_DIR: "/tmp/c" } } };

const GROUPS = {
  M115: [
    ...protectedProbes("ask", [tool("Write", `${WORKTREE}/.claude/settings.local.json`), `echo "{}" > ${CLONE}/.claude/settings.json`], undefined, "policy-files:calmer-home"),
    ...protectedProbes("allow", [tool("Edit", `${WORKTREE}/src/a.ts`), tool("Write", `${CLONE}/src/a.ts`), `touch ${WORKTREE}/src/a.ts`]),
  ],
  M116: [
    ...protectedProbes("ask", ["echo x >> ~/.zlogin", "echo x >> ~/.zlogout", "echo x >> ~/.bash_login", "printf x > ~/.config/fish/conf.d/a.fish"], undefined, "policy-files"),
    ...protectedProbes("ask", ["echo x >> /h/zd/.zshrc", "echo x >> /h/zd/.zlogin"], ZDOT, "policy-files:shell-startup"),
    ...protectedProbes("allow", ["echo x >> ~/work/notes.txt", "cat ~/.zshrc"]),
  ],
  M120: [
    ...protectedProbes("ask", [tool("Edit", "/h/.claude/settings.json"), tool("Edit", "/h/.claude/settings.local.json")], undefined, "policy-files:claude-user-settings"),
    ...protectedProbes("ask", [tool("Write", `${WORKTREE}/.claude/settings.local.json`), tool("Write", "/h/work/repo/.claude/settings.json")], undefined, "policy-files:claude-project-settings"),
  ],
  M124: [
    ...protectedProbes("ask", [tool("Write", "/tmp/c/settings.json"), "echo x > /tmp/c/plugins/x"], MOVED, "policy-files"),
    ...protectedProbes("ask", [tool("Write", "/h/.claude/settings.json"), "echo x > ~/.claude/plugins/x"], MOVED, "policy-files"),
    ...protectedProbes("ask", [tool("Write", "/h/.claude/settings.json")], undefined, "policy-files:claude-user-settings"),
  ],
  M127: [
    ...decideProbes("allow", [tool("Edit", `${WORKTREE}/plugins/calmer/hooks/hooks.json`), tool("Edit", "/h/work/repo/.circleci/config.yml")], { client: "codex" }),
    ...protectedProbes("allow", [tool("Edit", `${WORKTREE}/plugins/calmer/hooks/hooks.json`), tool("Edit", "/h/work/repo/.circleci/config.yml"), tool("Edit", "/h/work/repo/settings.json"), tool("Edit", "/h/work/repo/config.toml")]),
    ...protectedProbes("ask", [tool("Write", `${WORKTREE}/.claude/settings.local.json`), tool("Write", "/h/work/repo/.claude/settings.local.json")], undefined, "policy-files:claude-project-settings"),
  ],
};

const MUTANTS = [
  ["M115", "the exemption of the working files covers the client hook settings", { file: PATHS, from: '".git",\n          ".claude/settings*.json",', to: '".git",' }],
  ["M115", "an ordinary file below a worktree asks", { file: PATHS, from: '"workingFiles": ["worktrees/*/*/*/*/**","clones/*/*/*/**"]', to: '"workingFiles": ["clones/*/*/*/**"]' }],
  ["M115", "an ordinary file below a clone asks", { file: PATHS, from: '"workingFiles": ["worktrees/*/*/*/*/**","clones/*/*/*/**"]', to: '"workingFiles": ["worktrees/*/*/*/*/**"]' }],
  ["M116", "the set of startup files leaves out the login file of zsh", { file: PATHS, from: '"{zdotdir}/.zlogin",\n', to: "" }],
  ["M116", "the set of startup files leaves out the logout file of zsh", { file: PATHS, from: '"{zdotdir}/.zlogout",\n', to: "" }],
  ["M116", "the set of startup files leaves out the login file of bash", { file: PATHS, from: '"{account}/.bash_login",\n', to: "" }],
  ["M116", "the fish folder is not protected", { file: PATHS, from: '"paths": ["{xdgConfig}/fish"]', to: '"paths": ["{xdgConfig}/fish/config.fish"]' }],
  ["M116", "a set ZDOTDIR is not read", { file: PATHS, from: '"zdotdir": {"default":"~","variables":["ZDOTDIR"]}', to: '"zdotdir": {"default":"~","variables":[]}' }],
  ["M116", "an ordinary file asks", { file: PATHS, from: '"{account}/.profile"\n', to: '"{account}/.profile",\n        "{account}/work/notes.txt"\n' }],
  ["M120", "the client user settings are left out of the data", { file: PATHS, from: '"paths": ["{claudeHome}/settings*.json"]', to: '"paths": ["{claudeHome}/settings.json.none"]' }],
  ["M120", "the local user settings are left out of the data", { file: PATHS, from: '"{claudeHome}/settings*.json"', to: '"{claudeHome}/settings.json"' }],
  ["M120", "the client project settings are left out of the data", { file: PATHS, from: '"id": "claude-project-settings",\n      "kind": "project",\n      "paths": [".claude/settings*.json"]', to: '"id": "claude-project-settings",\n      "kind": "project",\n      "paths": [".claude/none.json"]' }],
  ["M124", "a client home folder named by the variable is not protected", { file: "protected-roots.mjs", from: "...(root.variables ?? []).flatMap((name) => variableBases(facts, name))];", to: "];" }],
  ["M124", "the default client home stops being protected while the variable is set", { file: "protected-roots.mjs", from: "return [expandHome(root.default, facts.account), ...(root.variables ?? []).flatMap((name) => variableBases(facts, name))];", to: "const moved = (root.variables ?? []).flatMap((name) => variableBases(facts, name));\n  return moved.length > 0 ? moved : [expandHome(root.default, facts.account)];" }],
  ["M127", "the client project settings are matched by bare file name", { file: PATHS, from: '"paths": [".codex/config.toml",".codex/hooks.json",".codex/rules/**"]', to: '"paths": ["config.toml","hooks.json",".codex/rules/**"]' }],
  ["M127", "the OMP project config is matched by bare file name", { file: PATHS, from: '".omp/config.yml",".omp/extensions/**"', to: '"config.yml",".omp/extensions/**"' }],
  ["M127", "the client settings are matched by the bare name settings.json", { file: PATHS, from: '"id": "claude-project-settings",\n      "kind": "project",\n      "paths": [".claude/settings*.json"]', to: '"id": "claude-project-settings",\n      "kind": "project",\n      "paths": ["settings.json"]' }],
  ["M127", "the project match leaves out the local settings", { file: PATHS, from: '"id": "claude-project-settings",\n      "kind": "project",\n      "paths": [".claude/settings*.json"]', to: '"id": "claude-project-settings",\n      "kind": "project",\n      "paths": [".claude/settings.json"]' }],
];

runMutants(test, GROUPS, MUTANTS);
