import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { integrityLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/integrity.mjs";
import { limitLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { otherHookLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/other-hooks.mjs";
import { pathDropLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/pathdrops.mjs";
import { doctorPorts } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/ports.mjs";
import { runDoctor } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/run.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { claude, codex, doctorWorld, omp } from "./lib/world.mjs";

const sha = (text) => createHash("sha256").update(text).digest("hex");

function releasePlugin(t) {
  const root = join(tmpDir(t, "doctor-release-"), "calmer");
  mkdirSync(join(root, "skills", "calmer", "scripts"), { recursive: true });
  writeFileSync(join(root, "skills", "calmer", "scripts", "calmer.mjs"), "export {};\n");
  writeFileSync(join(root, "package.json"), '{"version":"2.0.0"}\n');
  const files = { "package.json": sha('{"version":"2.0.0"}\n'), "skills/calmer/scripts/calmer.mjs": sha("export {};\n") };
  writeFileSync(join(root, "integrity.json"), JSON.stringify({ v: 2, files }));
  return { root, script: join(root, "skills", "calmer", "scripts", "calmer.mjs") };
}

function pluginLine(t, { env = {}, catalog, tamper } = {}) {
  const { root, script } = releasePlugin(t);
  const account = tmpDir(t, "doctor-c185-");
  if (catalog !== undefined) {
    mkdirSync(join(account, ".omp"), { recursive: true });
    writeFileSync(join(account, ".omp", "marketplaces.json"), JSON.stringify(catalog));
  }
  if (tamper !== undefined) writeFileSync(join(root, "package.json"), tamper);
  const ports = doctorPorts({ scriptPath: script, account, env, clients: new Map(), ancestor: null });
  assert.equal(ports.pluginRoot, root);
  return integrityLines(ports)[0];
}

test("the OMP pin is proved from the bytes: a release root is green whatever source.ref the catalog says (C185, M54)", (t) => {
  for (const catalog of [undefined, { ref: "v2.0.0" }, { ref: "v9.9.9" }, { source: { ref: "main" } }]) {
    const line = pluginLine(t, { catalog });
    assert.equal(line.level, "ok", JSON.stringify(catalog));
    assert.match(line.message, /^Plugin files: all 2 match this release/);
  }
});

test("one changed file is red whatever the catalog pins, and the line says it cannot tell who changed it (C185, M54)", (t) => {
  const line = pluginLine(t, { catalog: { ref: "v2.0.0", source: { ref: "v2.0.0" } }, tamper: '{"version":"2.0.0","planted":true}\n' });
  assert.equal(line.level, "fail");
  assert.equal(line.message, "Plugin file changed or missing: package.json. Install the plugin again. This check cannot tell who changed it.");
});

test("the Plugin files line reads the folder of the running calmer.mjs and not the default Claude plugin folder (C185, M137)", (t) => {
  const elsewhere = tmpDir(t, "doctor-claude-home-");
  const decoy = join(elsewhere, "plugins", "calmer");
  mkdirSync(decoy, { recursive: true });
  writeFileSync(join(decoy, "package.json"), "decoy\n");
  const line = pluginLine(t, { env: { CLAUDE_CONFIG_DIR: elsewhere } });
  assert.equal(line.level, "ok");
  const tampered = pluginLine(t, { env: { CLAUDE_CONFIG_DIR: elsewhere }, tamper: "changed\n" });
  assert.equal(tampered.level, "fail");
  assert.match(tampered.message, /package\.json/);
});

function claudeSettings(t, hooks, env = {}) {
  const world = doctorWorld(t, { env });
  const root = env.CLAUDE_CONFIG_DIR ?? join(world.account, ".claude");
  mkdirSync(join(root, "plugins", "other-plugin", "hooks"), { recursive: true });
  writeFileSync(join(root, "settings.json"), JSON.stringify({ hooks: { PostToolUse: hooks } }));
  return { ...world, root };
}

test("another PostToolUse hook in a settings file or a plugin is yellow and named (C105)", (t) => {
  const own = { matcher: "Bash", hooks: [{ type: "command", command: 'sh "/plugin/skills/calmer/scripts/clients/launcher.sh" --client claude --event post' }] };
  const other = { matcher: "*", hooks: [{ type: "command", command: "/usr/local/bin/audit-results.sh" }] };
  const world = claudeSettings(t, [own, other]);
  writeFileSync(join(world.root, "plugins", "other-plugin", "hooks", "hooks.json"), JSON.stringify({ hooks: { PostToolUse: [{ hooks: [{ command: "node /p/trim-output.mjs" }] }] } }));
  const [line] = otherHookLines(world.ports);
  assert.equal(line.level, "warn");
  assert.ok(line.message.includes("/usr/local/bin/audit-results.sh"));
  assert.ok(line.message.includes("node /p/trim-output.mjs"));
  assert.equal(line.message.includes("launcher.sh"), false);
  assert.match(line.message, /Claude keeps the last replacement that it receives/);
  assert.match(line.message, /unmasked text/);
});

test("a settings file with only Calmer's own hook, or none, adds no line, and CLAUDE_CONFIG_DIR is followed (C105)", (t) => {
  const own = { hooks: [{ command: "sh /p/clients/launcher.sh --client claude" }] };
  assert.deepEqual(otherHookLines(claudeSettings(t, [own]).ports), []);
  assert.deepEqual(otherHookLines(doctorWorld(t).ports), []);
  const moved = tmpDir(t, "doctor-moved-");
  const world = claudeSettings(t, [{ hooks: [{ command: "echo other" }] }], { CLAUDE_CONFIG_DIR: moved });
  assert.ok(otherHookLines(world.ports)[0].message.includes("echo other"));
});

test("the folder clause names only a client whose shell keeps its folder while its hook is not told (C236, M132)", (t) => {
  const { ports } = doctorWorld(t);
  const text = (adapters) => limitLines({ ...ports, clients: new Map(adapters.map((adapter) => [adapter.id, adapter])) })[0].details.join("\n");
  const told = text([claude, codex, omp]);
  assert.match(told, /A folder that a program changes for itself \(env -C, git -C, make -C or npm --prefix\) is not followed, so a bare file name after it, as in env -C \.claude rm settings\.json, is not read as a file of that folder, while a path written in full in a command that Calmer reads, as in env -C sub rm \.claude\/settings\.json, is judged as it stands in the call; on a client whose shell keeps its folder between calls while its hook is not told, neither is a cd below the session folder/);
  assert.doesNotMatch(told, /its shell keeps its folder between calls/);
  const untold = { ...claude, id: "claude", payloadCwdFollows: false };
  assert.match(text([untold, codex, omp]), /Claude: its shell keeps its folder between calls while its hook is not told, so a cd below the session folder is not followed/);
  assert.doesNotMatch(text([{ ...codex, shellKeepsCwd: false, payloadCwdFollows: false }]), /its shell keeps its folder between calls/);
  assert.equal((text([untold, { ...omp, shellKeepsCwd: true, payloadCwdFollows: false }]).match(/its shell keeps its folder between calls/g) ?? []).length, 2);
});

test("no printed line takes a repo-controlled name into a command, and doctor has no --fix (C146)", async (t) => {
  const repo = join(tmpDir(t, "doctor-c146-"), "x;touch pwned");
  mkdirSync(join(repo, "bin"), { recursive: true });
  const { ports, account } = doctorWorld(t, { env: { PATH: `/usr/bin:${join(repo, "bin")}` }, ports: { repoRoot: repo, pathRoots: [repo] } });
  const [line] = pathDropLines(ports);
  assert.ok(line.message.includes("x;touch pwned"));
  assert.doesNotMatch(line.message, /`[^`]*pwned[^`]*`/);
  assert.doesNotMatch(line.message, /\b(?:run|type|paste)\b[^.]*pwned/i);
  const refused = await runDoctor(["--fix"], { account, cwd: repo, clients: new Map() });
  assert.equal(refused.exit, 2);
  assert.equal(existsSync(join(repo, "pwned")), false);
  assert.equal(existsSync(join(account, "pwned")), false);
});
