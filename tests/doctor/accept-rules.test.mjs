import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorPorts } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/ports.mjs";
import { DOCTOR_USAGE, parseDoctorArgs, runDoctor } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/run.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";

const check = (body) => `export async function doctorChecks(ports) {\n${body}\n}\n`;
const ctxFor = (dir, extra = {}) => ({ checksDir: dir, home: null, account: "/nowhere", env: {}, cwd: "/nowhere", clients: new Map(), isTerminal: false, ancestor: null, ...extra });
const accepting = (t) => writeFiles(tmpDir(t, "doctor-accept-"), { "a.mjs": check('return { id: "a", level: "ok", message: `accept is ${ports.acceptRules}, all is ${ports.all}` };') });

test("the usage line names the accept flag", () => {
  assert.equal(DOCTOR_USAGE, "calmer doctor [--all] [--accept-rules] [--json]");
});

test("--accept-rules is parsed on its own and with --all, in any order, and is off by default", () => {
  assert.deepEqual(parseDoctorArgs([]), { all: false, acceptRules: false });
  assert.deepEqual(parseDoctorArgs(["--accept-rules"]), { all: false, acceptRules: true });
  assert.deepEqual(parseDoctorArgs(["--all", "--accept-rules"]), { all: true, acceptRules: true });
  assert.deepEqual(parseDoctorArgs(["--accept-rules", "--all"]), { all: true, acceptRules: true });
});

test("an argument that is not --all or --accept-rules is still a usage problem that names the argument", () => {
  for (const arg of ["--accept", "--accept-rules=yes", "--rules", "--fix"]) {
    assert.match(parseDoctorArgs(["--accept-rules", arg]).problem, new RegExp(`^calmer doctor: unexpected "${arg}"\\. usage: calmer doctor \\[--all\\] \\[--accept-rules\\] \\[--json\\]$`));
  }
});

test("the ports carry acceptRules as true only for the flag, so a check cannot get it by accident", () => {
  assert.equal(doctorPorts({}, { acceptRules: true }).acceptRules, true);
  assert.equal(doctorPorts({}, { acceptRules: false }).acceptRules, false);
  assert.equal(doctorPorts({}).acceptRules, false);
  assert.equal(doctorPorts({ acceptRules: true }).acceptRules, false);
  assert.equal(doctorPorts({}, { acceptRules: "yes" }).acceptRules, false);
});

test("a doctor run with the flag hands acceptRules to the checks, and one without it does not", async (t) => {
  const dir = accepting(t);
  assert.deepEqual((await runDoctor(["--accept-rules"], ctxFor(dir))).lines, ["accept is true, all is false"]);
  assert.deepEqual((await runDoctor([], ctxFor(dir))).lines, ["accept is false, all is false"]);
  assert.deepEqual((await runDoctor(["--all", "--accept-rules"], ctxFor(dir))).lines, ["accept is true, all is true"]);
});

test("the flag is not taken from the context, so only the command line can accept", async (t) => {
  const result = await runDoctor([], ctxFor(accepting(t), { acceptRules: true }));
  assert.deepEqual(result.lines, ["accept is false, all is false"]);
});
