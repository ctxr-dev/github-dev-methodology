import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ACCOUNT_LINE, ensureRecords, recordLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/records.mjs";
import { MISSING_RECORD_LINE, NO_PS_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/init/records.mjs";
import { nodePathFile, toolPathsFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { doctorWorld, levels } from "./lib/world.mjs";

function stub(folder, name) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), "#!/bin/sh\nexit 0\n");
  chmodSync(join(folder, name), 0o755);
  return join(folder, name);
}

async function recordedWorld(t, { bin = ["git", "gh", "ps"], recorded = {}, node = process.execPath } = {}) {
  const folder = tmpDir(t, "doctor-bin-");
  const paths = Object.fromEntries(bin.map((name) => [name, stub(folder, name)]));
  symlinkSync(process.execPath, join(folder, "node"));
  const world = doctorWorld(t, { env: { PATH: folder }, ports: { pathRoots: [], psCandidates: [] } });
  await world.ports.atomic.writeKind("tool-paths", toolPathsFile(world.home), { v: 2, ...paths, ...recorded });
  await world.ports.atomic.writeKind("node-path", nodePathFile(world.home), `${node}\n`);
  return { ...world, folder, paths };
}

const SYSTEM_PS = ["/bin/ps", "/usr/bin/ps"].find((path) => existsSync(path));
const STANDARD = ["/bin/ps", "/usr/bin/ps"];

test("a recorded node and tools that match the PATH read as one ok line", async (t) => {
  const { ports } = await recordedWorld(t, { bin: ["git", "gh"], recorded: { ps: SYSTEM_PS } });
  ports.psCandidates = STANDARD;
  const lines = recordLines(ports);
  assert.deepEqual(lines.map((line) => [line.id, line.level, line.message]), [["records", "ok", "Records: node, git, gh and ps match your PATH"]]);
  assert.ok(lines[0].details.some((text) => text.startsWith("node: ")));
});

test("R2-CI-7: the ok line names only the tools that have a record", async (t) => {
  const { ports } = await recordedWorld(t, { bin: [], recorded: { ps: SYSTEM_PS } });
  ports.psCandidates = STANDARD;
  const lines = recordLines(ports);
  assert.deepEqual(lines.map((line) => [line.id, line.level, line.message]), [["records", "ok", "Records: node and ps match your PATH"]]);
  assert.deepEqual(lines[0].details.map((text) => text.split(":")[0]), ["node", "ps"]);
});

test("R2-CI-7: a git or gh that the PATH finds and no record holds is yellow, not a match", async (t) => {
  const { ports, home, paths } = await recordedWorld(t, { bin: ["git", "gh"], recorded: { ps: SYSTEM_PS } });
  ports.psCandidates = STANDARD;
  await ports.atomic.writeKind("tool-paths", toolPathsFile(home), { v: 2, git: paths.git, ps: SYSTEM_PS });
  const lines = recordLines(ports);
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["records.gh", "warn"]]);
  assert.ok(lines[0].message.includes(realpathSync(paths.gh)));
  assert.match(lines[0].message, /^Calmer has not recorded gh yet/);
  assert.match(lines[0].message, /Run calmer doctor in your own terminal/);
});

test("a swapped node is red and names both paths", async (t) => {
  const other = stub(tmpDir(t, "doctor-node-"), "node");
  const { ports } = await recordedWorld(t, { node: other });
  const found = recordLines(ports).find((line) => line.id === "records.node");
  assert.equal(found.level, "fail");
  assert.match(found.message, /^The node on the PATH is .*node but Calmer recorded .*node\./);
  assert.ok(found.message.includes(other));
  assert.match(found.message, /remove state\/node-path/);
});

test("a git that differs from the PATH is red and says how to re-record", async (t) => {
  const other = stub(tmpDir(t, "doctor-git-"), "git");
  const { ports } = await recordedWorld(t, { recorded: { git: other } });
  const found = recordLines(ports).find((line) => line.id === "records.git");
  assert.equal(found.level, "fail");
  assert.ok(found.message.includes(other));
  assert.match(found.message, /If you changed it on purpose, remove state\/tool-paths in a terminal and run calmer doctor\./);
});

test("a recorded tool that is gone is red", async (t) => {
  const { ports } = await recordedWorld(t, { recorded: { gh: "/nowhere/gh" } });
  const found = recordLines(ports).find((line) => line.id === "records.gh");
  assert.equal(found.level, "fail");
  assert.match(found.message, /missing or not executable/);
});

test("a ps taken from the PATH is yellow, and red when the PATH now finds another", async (t) => {
  const { ports, paths } = await recordedWorld(t);
  const yellow = recordLines(ports).find((line) => line.id === "records.ps");
  assert.equal(yellow.level, "warn");
  assert.match(yellow.message, /^Calmer recorded the ps program that your PATH finds/);
  assert.ok(yellow.message.includes(`Check that ${paths.ps} is the real ps`));
  const other = stub(tmpDir(t, "doctor-ps-"), "ps");
  const swapped = await recordedWorld(t, { recorded: { ps: other } });
  assert.equal(recordLines(swapped.ports).find((line) => line.id === "records.ps").level, "fail");
});

test("a recorded system ps is quiet, and another ps on the PATH adds the other yellow line", async (t) => {
  const quiet = await recordedWorld(t, { bin: ["git", "gh"], recorded: { ps: SYSTEM_PS } });
  quiet.ports.psCandidates = STANDARD;
  assert.equal(recordLines(quiet.ports).find((line) => line.id === "records.ps"), undefined);
  const loud = await recordedWorld(t, { recorded: { ps: SYSTEM_PS } });
  loud.ports.psCandidates = STANDARD;
  const found = recordLines(loud.ports).find((line) => line.id === "records.ps");
  assert.equal(found.level, "warn");
  assert.ok(found.message.startsWith(`Calmer uses the ps program ${SYSTEM_PS}. Your PATH finds another one, `));
});

test("a machine with no ps and no record is red with the install line", (t) => {
  const { ports } = doctorWorld(t, { env: { PATH: "" }, ports: { pathRoots: [], psCandidates: [] } });
  const lines = recordLines(ports);
  assert.deepEqual(lines.map((line) => [line.level, line.message]), [["fail", NO_PS_LINE]]);
});

test("a missing record on a machine whose only ps is on the PATH asks for a terminal run and is not the no-ps line", (t) => {
  const folder = tmpDir(t, "doctor-path-ps-");
  stub(folder, "ps");
  const { ports } = doctorWorld(t, { env: { PATH: folder }, ports: { pathRoots: [], psCandidates: [] } });
  assert.deepEqual(recordLines(ports).map((line) => [line.level, line.message]), [["warn", MISSING_RECORD_LINE]]);
});

test("a recorded ps that is gone is red and says that it is missing, whatever the PATH finds", async (t) => {
  const { ports } = await recordedWorld(t, { recorded: { ps: "/nowhere/ps" } });
  const found = recordLines(ports).find((line) => line.id === "records.ps");
  assert.equal(found.level, "fail");
  assert.match(found.message, /^Calmer recorded ps at \/nowhere\/ps, but it is missing or not executable\./);
});

test("a recorded ps that a standard path reaches through a link is the system ps and is quiet", async (t) => {
  const target = stub(tmpDir(t, "doctor-ps-real-"), "ps");
  const link = join(tmpDir(t, "doctor-ps-link-"), "ps");
  symlinkSync(target, link);
  const { ports } = await recordedWorld(t, { bin: ["git", "gh"], recorded: { ps: target } });
  ports.psCandidates = [link];
  assert.equal(recordLines(ports).find((line) => line.id === "records.ps"), undefined);
});

test("a missing record on a machine that has ps asks for a terminal run", (t) => {
  const { ports } = doctorWorld(t, { env: { PATH: "" }, ports: { pathRoots: [] } });
  assert.deepEqual(recordLines(ports).map((line) => [line.level, line.message]), [["warn", MISSING_RECORD_LINE]]);
});

test("an account with no entry in the account database is red with the plain line", (t) => {
  const { ports } = doctorWorld(t, { ports: { account: null } });
  assert.deepEqual(recordLines(ports).map((line) => [line.id, line.level, line.message]), [["records.account", "fail", ACCOUNT_LINE]]);
});

test("a terminal run with no client above writes the missing record and never replaces one", async (t) => {
  const folder = tmpDir(t, "doctor-first-");
  stub(folder, "git");
  stub(folder, "gh");
  const { ports, home } = doctorWorld(t, { env: { PATH: folder }, ports: { pathRoots: [], isTerminal: true, probe: () => null } });
  const step = await ensureRecords(ports);
  assert.equal(step.status, "written");
  const first = ports.atomic.readKind("tool-paths", toolPathsFile(home));
  assert.equal(first.status, "ok");
  assert.ok(first.value.git.endsWith("/git"));
  await ports.atomic.writeKind("tool-paths", toolPathsFile(home), { v: 2, ...first.value, git: "/kept/git" });
  const again = await ensureRecords(ports);
  assert.equal(again.status, "kept");
  assert.equal(ports.atomic.readKind("tool-paths", toolPathsFile(home)).value.git, "/kept/git");
});

test("a run that is not a terminal, or has a client above, writes no record", async (t) => {
  const folder = tmpDir(t, "doctor-none-");
  stub(folder, "git");
  const quiet = doctorWorld(t, { env: { PATH: folder }, ports: { pathRoots: [], isTerminal: false, probe: () => null } });
  assert.equal(await ensureRecords(quiet.ports), null);
  const client = doctorWorld(t, { env: { PATH: folder }, ports: { pathRoots: [], isTerminal: true, probe: () => "claude" } });
  assert.equal((await ensureRecords(client.ports)).status, "under-client");
  assert.equal(client.ports.atomic.readKind("tool-paths", toolPathsFile(client.home)).status, "missing");
});
