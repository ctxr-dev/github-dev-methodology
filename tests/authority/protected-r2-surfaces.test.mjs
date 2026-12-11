import assert from "node:assert/strict";
import { test } from "node:test";
import { SOLO, mismatches } from "./lib/hardening-kit.mjs";

const withFacts = (facts) => ({ ...SOLO, facts });
const writeTool = (path) => ({ tool: "Write", path });
const writeAndEdit = (paths) => paths.flatMap((path) => [writeTool(path), { tool: "Edit", path }, `tee ${path}`, `cp /tmp/x ${path}`, `mv /tmp/x ${path}`]);

const OMP_USER_LAYER = ["/h/.omp/agent/extensions/x.js", "/h/.omp/agent/extensions/pack/index.ts", "/h/.omp/agent/hooks/pre/x.js", "/h/.omp/agent/hooks/post/x.js", "/h/.omp/agent/rules/x.md", "/h/.omp/agent/AGENTS.md"];
const GIT_HOOKS = ["/h/work/repo/.git/hooks/post-commit", "/h/work/repo/.git/hooks/pre-push", "/h/work/repo/.git/hooks/pre-commit"];
const GH_FILES = ["/h/.config/gh/hosts.yml", "/h/.config/gh/config.yml", "/h/.config/gh/state.yml"];
const LINKED = { gitDirs: ["/h/main/.git/worktrees/w1", "/h/main/.git"] };

test("R2-AU-14: a write below the extensions, hooks or rules folder of the OMP user layer or to its AGENTS.md asks like the project layer", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(OMP_USER_LAYER), "ask", SOLO), []);
  assert.deepEqual(await mismatches(writeAndEdit(OMP_USER_LAYER.map((path) => path.replace("/h/.omp/agent", "/h/work/repo/.omp"))), "ask", SOLO), []);
});

test("R2-AU-14: a reader, the notes file and the other OMP folders stay out of the user-layer rule", async () => {
  const quiet = [...OMP_USER_LAYER.map((path) => `cat ${path}`), "ls /h/.omp/agent/extensions", "tee /h/.omp/agent/notes.txt", "tee /h/.omp/agent/skills-notes.md", "tee /h/.omp/agent/extensions-notes.txt"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

test("R2-AU-14: the user layer follows PI_CODING_AGENT_DIR", async () => {
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/omp-agent/extensions/x.js", "/h/omp-agent/hooks/pre/x.js", "/h/omp-agent/rules/x.md", "/h/omp-agent/AGENTS.md"]), "ask", moved), []);
});

test("R2-AU-15: a write below the git hooks folder of the session repository asks, by a file tool and by a command", async () => {
  assert.deepEqual(await mismatches([...writeAndEdit(GIT_HOOKS), "rm /h/work/repo/.git/hooks/pre-push", "rm -rf /h/work/repo/.git/hooks", "mv /h/work/repo/.git/hooks /tmp/hooks", "chmod +x /h/work/repo/.git/hooks/post-commit", "sed -i s/a/b/ /h/work/repo/.git/hooks/pre-push"], "ask", SOLO), []);
});

test("R2-AU-15: a write to HEAD of the git directory asks, while reading it and the other files of the folder pass", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(["/h/work/repo/.git/HEAD"]), "ask", SOLO), []);
  const quiet = ["cat /h/work/repo/.git/HEAD", "cat /h/work/repo/.git/hooks/pre-commit", "ls /h/work/repo/.git/hooks", "tee /h/work/repo/.git/info/exclude", "tee /h/work/repo/.git/description", "tee /h/work/repo/.git/hooks-notes.txt"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

test("R2-AU-15: a linked worktree reaches the hooks folder and HEAD of the common directory and of its own git directory", async () => {
  const linked = withFacts(LINKED);
  const asks = writeAndEdit(["/h/main/.git/hooks/post-commit", "/h/main/.git/hooks/pre-push", "/h/main/.git/HEAD", "/h/main/.git/worktrees/w1/HEAD", "/h/main/.git/worktrees/other/HEAD", "/h/main/.git/worktrees/w1/config.worktree"]);
  assert.deepEqual(await mismatches(asks, "ask", linked), []);
  assert.deepEqual(await mismatches(["cat /h/main/.git/hooks/pre-push", "tee /h/main/.git/worktrees/w1/gitdir", "tee /h/main/.git/worktrees/w1/locked"], "pass", linked), []);
});

test("R2-AU-16: every file of the gh configuration folder asks, hosts.yml included, and the folder as a whole cannot be removed or moved", async () => {
  assert.deepEqual(await mismatches([...writeAndEdit(GH_FILES), "rm -rf /h/.config/gh", "mv /h/.config/gh /tmp/gh"], "ask", SOLO), []);
  assert.deepEqual(await mismatches(["cat /h/.config/gh/hosts.yml", "ls /h/.config/gh", "tee /h/.config/gh-notes.txt", "tee /h/.config/ghx/hosts.yml"], "pass", SOLO), []);
});

test("R2-AU-16: the gh folder follows GH_CONFIG_DIR", async () => {
  const moved = withFacts({ env: { GH_CONFIG_DIR: "/h/ghcfg" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/ghcfg/hosts.yml", "/h/ghcfg/config.yml", "/h/ghcfg/state.yml"]), "ask", moved), []);
});
