import assert from "node:assert/strict";
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { DEV_COMMAND, bootstrapProblems, main } from "../tools/dev/bootstrap.mjs";
import { fakeBin, git, makeRepo, tempDir } from "../gate/helpers.mjs";

function toolbox() {
  const account = tempDir("boot-account-");
  const bin = tempDir("boot-bin-");
  fakeBin(bin, "git");
  fakeBin(bin, "gh");
  return { account, bin, state: join(account, ".calmer", "state"), env: { GATE_ACCOUNT_HOME: account, PATH: bin } };
}

const outsideClient = { ps: "/bin/ps", ancestor: () => null, stdinIsTTY: true };

const cleanGh = (args) => (args[0] === "auth"
  ? { status: 0, stdout: "github_pat_fixture\n", stderr: "" }
  : { status: 1, stdout: "HTTP/2.0 403 Forbidden\r\n\r\n", stderr: "gh: Resource not accessible by personal access token (HTTP 403)\n" });

test("under a client ancestor it refuses with exit 4, prints the terminal command and writes nothing", async () => {
  const { env, account } = toolbox();
  const io = bufferIo({ env });
  assert.equal(await main([], io, { ps: "/bin/ps", ancestor: () => "claude" }), 4);
  assert.match(io.stderr(), /refuses to run: it runs under claude/);
  assert.ok(io.stderr().includes(`Run it in your own terminal: ${DEV_COMMAND}`));
  assert.equal(existsSync(join(account, ".calmer")), false);
});

test("an ancestry that cannot be read is refused like a client", async () => {
  const { env } = toolbox();
  const io = bufferIo({ env });
  assert.equal(await main([], io, { ps: "/bin/ps", ancestor: () => "unknown" }), 4);
  assert.match(io.stderr(), /ancestry could not be read/);
});

test("without ps at /bin/ps or /usr/bin/ps it refuses instead of guessing", async () => {
  const { env } = toolbox();
  const io = bufferIo({ env });
  assert.equal(await main([], io, { ps: null }), 1);
  assert.match(io.stderr(), /\/bin\/ps or \/usr\/bin\/ps/);
});

test("without a terminal on standard input it refuses with exit 4 and writes nothing, though no client is an ancestor", async () => {
  const { env, account } = toolbox();
  const io = bufferIo({ env });
  assert.equal(await main([], io, { ...outsideClient, stdinIsTTY: false }), 4);
  assert.match(io.stderr(), /refuses to run: standard input is not a terminal/);
  assert.ok(io.stderr().includes(`Run it in your own terminal: ${DEV_COMMAND}`));
  assert.equal(existsSync(join(account, ".calmer")), false);
});

test("a client ancestor is named before the terminal check", async () => {
  const { env } = toolbox();
  const io = bufferIo({ env });
  assert.equal(await main([], io, { ps: "/bin/ps", ancestor: () => "claude", stdinIsTTY: false }), 4);
  assert.match(io.stderr(), /refuses to run: it runs under claude/);
});

test("outside a client it writes node-path and tool-paths", async () => {
  const { env, state, bin } = toolbox();
  const io = bufferIo({ env });
  assert.equal(await main([], io, outsideClient), 0, io.stderr());
  assert.equal(readFileSync(join(state, "node-path"), "utf8"), `${realpathSync(process.execPath)}\n`);
  assert.deepEqual(JSON.parse(readFileSync(join(state, "tool-paths"), "utf8")), {
    gh: join(bin, "gh"), git: join(bin, "git"), ps: "/bin/ps",
  });
  assert.match(io.stdout(), /wrote .*node-path\nwrote .*tool-paths/);
});

test("bootstrap records the first of /bin/ps and /usr/bin/ps, never a ps that PATH finds", async () => {
  const { env, state, bin } = toolbox();
  fakeBin(bin, "ps");
  const io = bufferIo({ env });
  assert.equal(await main([], io, { ancestor: () => null, stdinIsTTY: true }), 0, io.stderr());
  const { ps } = JSON.parse(readFileSync(join(state, "tool-paths"), "utf8"));
  assert.ok(["/bin/ps", "/usr/bin/ps"].includes(ps), `recorded ${ps}`);
});

test("a second run keeps both records byte for byte", async () => {
  const { env, state } = toolbox();
  await main([], bufferIo({ env }), outsideClient);
  const before = [readFileSync(join(state, "node-path"), "utf8"), readFileSync(join(state, "tool-paths"), "utf8")];
  const io = bufferIo({ env });
  assert.equal(await main([], io, outsideClient), 0);
  assert.match(io.stdout(), /kept .*node-path\nkept .*tool-paths/);
  assert.deepEqual([readFileSync(join(state, "node-path"), "utf8"), readFileSync(join(state, "tool-paths"), "utf8")], before);
});

test("an existing entry is never replaced and only the missing keys are added", async () => {
  const { env, state, bin } = toolbox();
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "tool-paths"), `${JSON.stringify({ git: "/custom/git" })}\n`);
  writeFileSync(join(state, "node-path"), "/custom/node\n");
  const io = bufferIo({ env });
  assert.equal(await main([], io, outsideClient), 0);
  assert.deepEqual(JSON.parse(readFileSync(join(state, "tool-paths"), "utf8")), { gh: join(bin, "gh"), git: "/custom/git", ps: "/bin/ps" });
  assert.equal(readFileSync(join(state, "node-path"), "utf8"), "/custom/node\n");
  assert.match(io.stdout(), /added ps, gh to/);
});

test("a tool that is not on PATH stops everything and writes nothing", async () => {
  const { env, account } = toolbox();
  const io = bufferIo({ env: { ...env, PATH: tempDir("empty-bin-") } });
  assert.equal(await main([], io, outsideClient), 1);
  assert.match(io.stderr(), /not on PATH: git, gh/);
  assert.equal(existsSync(join(account, ".calmer")), false);
});

test("the account sentinel moves the records to the folder it names", async () => {
  const { env, account } = toolbox();
  const elsewhere = tempDir("calmer-home-");
  writeFileSync(join(account, ".calmer.configured"), `${elsewhere}\n`);
  assert.equal(await main([], bufferIo({ env }), outsideClient), 0);
  assert.ok(existsSync(join(elsewhere, "state", "node-path")));
  assert.equal(existsSync(join(account, ".calmer")), false);
});

test("a tool-paths file that is not JSON is an error, not overwritten", async () => {
  const { env, state } = toolbox();
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "tool-paths"), "{broken");
  const io = bufferIo({ env });
  assert.equal(await main([], io, outsideClient), 1);
  assert.match(io.stderr(), /not valid JSON/);
  assert.equal(readFileSync(join(state, "tool-paths"), "utf8"), "{broken");
});

function checkedRepo() {
  const repo = makeRepo();
  const tool = join(repo.state, "tools", "openspec");
  fakeBin(join(tool, "node_modules", ".bin"), "openspec");
  copyFileSync(join(repo.root, "tests", "tools", "openspec", "package-lock.json"), join(tool, "package-lock.json"));
  return { repo, env: { GATE_ACCOUNT_HOME: repo.account }, lock: join(tool, "package-lock.json") };
}

test("bootstrap:check is quiet for a clone that is set up", () => {
  const { repo, env } = checkedRepo();
  assert.deepEqual(bootstrapProblems({ cwd: repo.root, env, nodeVersion: "22.22.3", gh: cleanGh }), []);
});

test("bootstrap:check names each missing piece", () => {
  const { repo, env } = checkedRepo();
  git(repo.root, "config", "--unset", "core.hooksPath");
  chmodSync(join(repo.root, ".githooks", "pre-push"), 0o644);
  const problems = bootstrapProblems({ cwd: repo.root, env, nodeVersion: "22.22.2", gh: cleanGh });
  assert.equal(problems.length, 3);
  assert.match(problems.join("\n"), /core\.hooksPath is not \.githooks[\s\S]*not executable[\s\S]*Node 22\.22\.2 is below 22\.22\.3/);
});

const INSTALL_COMMAND = /^openspec is not the copy installed from the lockfile: mkdir -p .*tools\/openspec && cp tests\/tools\/openspec\/package\.json tests\/tools\/openspec\/package-lock\.json .* && \(cd .*tools\/openspec && npm ci --ignore-scripts\)$/;

test("bootstrap:check prints the install command for a tool that is not installed from its lockfile", () => {
  const { repo } = checkedRepo();
  const env = { GATE_ACCOUNT_HOME: tempDir("other-account-") };
  const [problem] = bootstrapProblems({ cwd: repo.root, env, nodeVersion: "26.0.0", gh: cleanGh });
  assert.match(problem, INSTALL_COMMAND);
});

test("bootstrap:check prints the same install command when the installed lockfile is missing", () => {
  const { repo, env, lock } = checkedRepo();
  rmSync(lock);
  const problems = bootstrapProblems({ cwd: repo.root, env, nodeVersion: "22.22.3", gh: cleanGh });
  assert.equal(problems.length, 1);
  assert.match(problems[0], INSTALL_COMMAND);
});

test("bootstrap:check prints the same install command when the installed lockfile differs by one byte", () => {
  const { repo, env, lock } = checkedRepo();
  appendFileSync(lock, "\n");
  const problems = bootstrapProblems({ cwd: repo.root, env, nodeVersion: "22.22.3", gh: cleanGh });
  assert.equal(problems.length, 1);
  assert.match(problems[0], INSTALL_COMMAND);
});

test("--check exits 1 with the problems on stderr and 0 when there are none, and needs no terminal", async () => {
  const { repo, env } = checkedRepo();
  const clean = bufferIo({ env, cwd: repo.root });
  assert.equal(await main(["--check"], clean, { nodeVersion: "22.22.3", gh: cleanGh, stdinIsTTY: false }), 0);
  const failing = bufferIo({ env, cwd: repo.root });
  assert.equal(await main(["--check"], failing, { nodeVersion: "20.0.0", gh: cleanGh }), 1);
  assert.match(failing.stderr(), /Node 20\.0\.0 is below 22\.22\.3/);
  assert.equal(await main(["--other"], bufferIo({ env }), {}), 64);
});
