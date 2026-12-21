import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { preCanary, resultCanary } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/canary.mjs";
import { HUNG_NODE_LINE, hooksLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/hooks.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { shellSyntax } from "./lib/shell.mjs";
import { HOUR, MINUTE, SECOND, claude, codex, doctorWorld, ids, levels, omp } from "./lib/world.mjs";

test("a plain terminal reads not checked for every client and is no error", (t) => {
  const { ports } = doctorWorld(t);
  for (const adapter of [claude, codex, omp]) assert.equal(preCanary(ports, adapter).state, "not-checked");
  const lines = hooksLines(ports);
  assert.deepEqual(levels(lines), ["ok"]);
  assert.match(lines[0].message, /not checked from a plain terminal/);
});

test("inside a client a pre stamp younger than 60 s is green and reads ok on that client", (t) => {
  const { ports, stamp } = doctorWorld(t, { ancestor: "claude" });
  stamp("hook-pre", "claude", 30 * SECOND);
  const lines = hooksLines(ports);
  assert.deepEqual(lines.map((line) => line.message), ["Hooks: ok on Claude"]);
  assert.ok(lines[0].details.some((text) => text.startsWith("Claude: live check green")));
});

test("the newer of the pre and the doctor stamp counts, and an older one fails", (t) => {
  const { ports, stamp } = doctorWorld(t, { ancestor: "claude" });
  stamp("hook-pre", "claude", 5 * MINUTE);
  stamp("hook-doctor", "claude", 10 * SECOND);
  assert.equal(preCanary(ports, claude).state, "green");
  stamp("hook-doctor", "claude", 2 * MINUTE);
  assert.equal(preCanary(ports, claude).state, "red");
});

test("a missing or stale pre stamp inside a client is red with the four likely causes", (t) => {
  const { ports, stamp } = doctorWorld(t, { ancestor: "claude" });
  for (const seed of [() => {}, () => stamp("hook-pre", "claude", 90 * SECOND)]) {
    seed();
    const lines = hooksLines(ports);
    assert.deepEqual(ids(lines), ["hooks.canary"]);
    assert.equal(lines[0].level, "fail");
    for (const cause of ["the hook did not run", "node is missing from the PATH that Claude gives its hooks", "node is too old", "no entry in the account database"]) assert.match(lines[0].message, new RegExp(cause));
  }
});

test("a read-only stamp folder is its own finding and not a red canary", (t) => {
  const { ports, lock, home } = doctorWorld(t, { ancestor: "claude" });
  lock();
  try {
    const lines = hooksLines(ports);
    assert.deepEqual(ids(lines), ["hooks.stamps"]);
    assert.equal(lines[0].level, "warn");
    assert.match(lines[0].message, /read-only/);
  } finally {
    chmodSync(join(home, "state"), 0o755);
  }
});

test("where Calmer is not configured the canary reads not configured", (t) => {
  const { ports } = doctorWorld(t, { configured: false, ancestor: "claude" });
  assert.equal(preCanary(ports, claude).state, "not-configured");
  assert.match(hooksLines(ports)[0].message, /not configured/);
});

test("a client that is above this process but unknown falls back to its environment markers", (t) => {
  const { ports } = doctorWorld(t, { ancestor: "unknown", env: { CLAUDECODE: "1" } });
  assert.equal(preCanary(ports, claude).state, "red");
  assert.equal(preCanary(ports, codex).state, "not-checked");
});

test("a Codex canary that is red says that Codex skips an untrusted hook, asks for the trust, and offers no bypass", (t) => {
  const { ports } = doctorWorld(t, { ancestor: "codex" });
  const [line] = hooksLines(ports);
  assert.equal(line.level, "fail");
  assert.match(line.message, /no trust record until you trust it in \/hooks/);
  assert.match(line.message, /codex exec prints none/);
  assert.match(line.message, /A plugin update needs a new trust\. Trust the hooks of the plugin in \/hooks\.$/);
  assert.doesNotMatch(line.message, /without a message/);
  assert.match(line.message, /\/hooks/);
  assert.doesNotMatch(line.message, /bypass/);
  assert.doesNotMatch(line.message, /--dangerously/);
});

test("the result hook is red when the pre stamp is more than 10 minutes newer than the newest post", (t) => {
  const { ports, stamp } = doctorWorld(t, { names: ["claude"] });
  stamp("hook-pre", "claude", 5 * MINUTE);
  stamp("hook-post", "claude", 20 * MINUTE);
  assert.equal(resultCanary(ports, claude).state, "red");
  const lines = hooksLines(ports);
  assert.deepEqual(ids(lines), ["hooks.result"]);
  assert.equal(lines[0].level, "fail");
});

test("a pause before doctor is not red because the doctor stamp is never the newest pre", (t) => {
  const { ports, stamp } = doctorWorld(t, { names: ["claude"], ancestor: "claude" });
  stamp("hook-post", "claude", 40 * MINUTE);
  stamp("hook-pre", "claude", 41 * MINUTE);
  stamp("hook-doctor", "claude", 5 * SECOND);
  assert.equal(resultCanary(ports, claude).state, "green");
  assert.deepEqual(levels(hooksLines(ports)), ["ok"]);
});

test("with no post the result hook is red after 10 minutes and not checked yet before", (t) => {
  const { ports, stamp } = doctorWorld(t, { names: ["claude"] });
  stamp("hook-pre", "claude", 2 * MINUTE);
  assert.equal(resultCanary(ports, claude).state, "not-checked-yet");
  stamp("hook-pre", "claude", 11 * MINUTE);
  assert.equal(resultCanary(ports, claude).state, "red");
});

test("with no pre the result hook reads not checked yet, and a client idle for 24 hours is skipped", (t) => {
  const { ports, stamp } = doctorWorld(t, { names: ["claude"] });
  stamp("hook-post", "claude", 3 * MINUTE);
  assert.equal(resultCanary(ports, claude).state, "not-checked-yet");
  stamp("hook-pre", "claude", 30 * HOUR);
  stamp("hook-post", "claude", 40 * HOUR);
  assert.equal(resultCanary(ports, claude).state, "idle");
});

test("a failure within 48 hours is printed with its time and the hung node limit, and an older one is not", (t) => {
  const { ports, stamp } = doctorWorld(t, { names: ["claude"] });
  stamp("hook-failed", "claude", 3 * HOUR);
  const [line] = hooksLines(ports);
  assert.equal(line.id, "hooks.failure");
  assert.equal(line.level, "warn");
  assert.match(line.message, /^The hook failed; the last failure was 2026-12-01T09:00:00Z /);
  assert.ok(line.message.includes(HUNG_NODE_LINE));
  stamp("hook-failed", "claude", 49 * HOUR);
  assert.deepEqual(levels(hooksLines(ports)), ["ok"]);
});

test("a garbage stamp counts as missing", (t) => {
  const { ports, home } = doctorWorld(t, { ancestor: "claude" });
  writeFileSync(join(home, "state", "hook-pre.claude"), "not a number\n");
  assert.equal(preCanary(ports, claude).state, "red");
});

function pluginWith(t, { mode = 0o755, text = "#!/bin/sh\nexit 0\n" } = {}) {
  const root = tmpDir(t, "doctor-plugin-");
  mkdirSync(join(root, "clients"), { recursive: true });
  writeFileSync(join(root, "calmer.mjs"), "");
  writeFileSync(join(root, "clients", "launcher.sh"), text);
  chmodSync(join(root, "clients", "launcher.sh"), mode);
  return join(root, "calmer.mjs");
}

test("a missing launcher is red and names the path", (t) => {
  const { ports } = doctorWorld(t, { scriptPath: join(tmpDir(t, "doctor-empty-"), "calmer.mjs") });
  const lines = hooksLines(ports);
  assert.equal(lines[0].id, "hooks.launcher");
  assert.equal(lines[0].level, "fail");
  assert.match(lines[0].message, /launcher is missing at .*launcher\.sh/);
});

test("a launcher that is not executable is red", (t) => {
  const { ports } = doctorWorld(t, { scriptPath: pluginWith(t, { mode: 0o644 }) });
  assert.match(hooksLines(ports)[0].message, /not executable/);
});

test("a truncated launcher is red and says that it fails sh -n, checked by a real sh -n", (t) => {
  const scriptPath = pluginWith(t, { text: "#!/bin/sh\nif true; then\n  echo half\n" });
  const { ports } = doctorWorld(t, { scriptPath, ports: { exec: { shellSyntax } } });
  const lines = hooksLines(ports);
  assert.equal(lines[0].level, "fail");
  assert.match(lines[0].message, /fails sh -n/);
  assert.match(lines[0].message, /Install the plugin again/);
});

test("the real launcher of this plugin passes sh -n", (t) => {
  const { ports } = doctorWorld(t, { ports: { exec: { shellSyntax } } });
  assert.deepEqual(levels(hooksLines(ports)), ["ok"]);
});
