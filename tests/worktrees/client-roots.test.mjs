import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs";
import { clientWorktreeRoots, parseOmpWorktreeBase } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/client-roots.mjs";

const ACCOUNT = "/Users/u";
const exec = { binary: () => { throw Object.assign(new Error("not recorded"), { name: "ExecRefused" }); } };

function account(t) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "calmer-client-roots-")));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

function write(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const portsOf = (folder, env = {}) => ({ home: join(folder, ".calmer"), account: folder, env, cwd: folder, exec });
const clientRootsOf = (ports) => doctorChecks(ports).filter((line) => line.id === "client-roots");

test("D1048: the worktree block of the OMP config gives the base, with ~/ meaning the account folder", () => {
  assert.equal(parseOmpWorktreeBase("worktree:\n  base: ~/Calmer/worktrees\n", ACCOUNT), "/Users/u/Calmer/worktrees");
  assert.equal(parseOmpWorktreeBase("worktree:\n  base: /srv/wt\n", ACCOUNT), "/srv/wt");
  assert.equal(parseOmpWorktreeBase("a: 1\nworktree:\n    base: \"/srv/wt\" # mine\nb: 2\n", ACCOUNT), "/srv/wt");
  assert.equal(parseOmpWorktreeBase("worktree:\r\n  base: '/srv/wt'\r\n", ACCOUNT), "/srv/wt");
});

test("D1048: a base that OMP does not take, or that is outside the worktree block, is not read", () => {
  const texts = ["", "worktree:\n  base: relative/wt\n", "worktree:\n  base:\n", "task:\n  base: /srv/wt\n", "worktree:\n  other: 1\ntask:\n  base: /srv/wt\n", "  worktree:\n    base: /srv/wt\n", "# worktree:\n#   base: /srv/wt\n", "worktree: {base: /srv/wt}\n"];
  for (const text of texts) assert.equal(parseOmpWorktreeBase(text, ACCOUNT), null, JSON.stringify(text));
  assert.equal(parseOmpWorktreeBase("worktree:\n  base: ~/wt\n", null), null);
});

test("D1048: the OMP base is read from the agent folder of the account, or from PI_CODING_AGENT_DIR when that is set", (t) => {
  const folder = account(t);
  write(join(folder, ".omp", "agent", "config.yml"), "worktree:\n  base: /from/account\n");
  write(join(folder, "elsewhere", "config.yml"), "worktree:\n  base: /from/variable\n");
  assert.equal(clientWorktreeRoots({ account: folder, env: {} }).ompBase, "/from/account");
  assert.equal(clientWorktreeRoots({ account: folder, env: { PI_CODING_AGENT_DIR: join(folder, "elsewhere") } }).ompBase, "/from/variable");
});

test("D1048: no config file, a config that is a folder, and no account give no OMP base", (t) => {
  const folder = account(t);
  assert.equal(clientWorktreeRoots({ account: folder, env: {} }).ompBase, null);
  mkdirSync(join(folder, ".omp", "agent", "config.yml"), { recursive: true });
  assert.equal(clientWorktreeRoots({ account: folder, env: {} }).ompBase, null);
  assert.equal(clientWorktreeRoots({ account: null, env: {} }).ompBase, null);
});

test("D1048: the Codex worktree root is worktrees inside CODEX_HOME, else inside .codex of the account folder", () => {
  assert.equal(clientWorktreeRoots({ account: ACCOUNT, env: {} }).codexRoot, "/Users/u/.codex/worktrees");
  assert.equal(clientWorktreeRoots({ account: ACCOUNT, env: { CODEX_HOME: "/srv/codex" } }).codexRoot, "/srv/codex/worktrees");
  assert.equal(clientWorktreeRoots({ account: null, env: {} }).codexRoot, null);
  assert.equal(clientWorktreeRoots({ account: null, env: { CODEX_HOME: "/srv/codex" } }).codexRoot, "/srv/codex/worktrees");
});

test("D1048: doctorChecks warns when the OMP worktree.base in config.yml is the Calmer root, lies inside it or holds it", (t) => {
  const folder = account(t);
  const legacy = join(folder, ".calmer", "worktrees");
  for (const base of [legacy, join(legacy, "omp"), join(folder, ".calmer")]) {
    write(join(folder, ".omp", "agent", "config.yml"), `worktree:\n  base: ${base}\n`);
    const [line, ...rest] = clientRootsOf(portsOf(folder));
    assert.deepEqual([line.level, rest.length], ["warn", 0], base);
    assert.equal(line.message, `worktree.base is ${base}, which is the Calmer worktrees root or holds it: OMP clear deletes unknown folders there as orphans`);
  }
});

test("D1048: doctorChecks warns when CODEX_HOME makes the Codex worktree root the Calmer root", (t) => {
  const folder = account(t);
  const home = join(folder, ".calmer");
  const [line] = clientRootsOf(portsOf(folder, { CODEX_HOME: home }));
  assert.deepEqual([line.level, line.message], ["warn", `the Codex worktree root is ${join(home, "worktrees")}, which is the Calmer worktrees root or holds it: OMP clear deletes unknown folders there as orphans`]);
});

test("D1048: doctorChecks warns once for each client value that points at the Calmer root", (t) => {
  const folder = account(t);
  const legacy = join(folder, ".calmer", "worktrees");
  write(join(folder, ".omp", "agent", "config.yml"), `worktree:\n  base: ${legacy}\n`);
  const lines = clientRootsOf(portsOf(folder, { OMP_WORKTREE_DIR: legacy, CODEX_HOME: join(folder, ".calmer") }));
  assert.deepEqual(lines.map((line) => line.message.split(" is ")[0]), ["OMP_WORKTREE_DIR", "worktree.base", "the Codex worktree root"]);
});

test("D1048: doctorChecks follows the recorded root, so a base on the legacy folder is not a warning once the root is elsewhere", (t) => {
  const folder = account(t);
  const home = join(folder, ".calmer");
  write(join(home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": join(folder, "Calmer", "worktrees") } }));
  write(join(folder, ".omp", "agent", "config.yml"), `worktree:\n  base: ${join(home, "worktrees")}\n`);
  assert.deepEqual(clientRootsOf(portsOf(folder)).map((line) => line.level), ["ok"]);
});

test("D1049: the ok line names the two values that were read and says that the OMP project settings are not read", (t) => {
  const folder = account(t);
  write(join(folder, ".omp", "agent", "config.yml"), "worktree:\n  base: /srv/wt\n");
  const [line] = clientRootsOf(portsOf(folder));
  assert.deepEqual([line.level, line.message], ["ok", `no client worktree root points at the Calmer root (read: OMP worktree.base /srv/wt, Codex worktree root ${join(folder, ".codex", "worktrees")}; the OMP project settings are not read)`]);
  const bare = clientRootsOf(portsOf(account(t)))[0];
  assert.match(bare.message, /\(read: OMP worktree\.base not set, Codex worktree root .*\/\.codex\/worktrees; the OMP project settings are not read\)$/);
});
