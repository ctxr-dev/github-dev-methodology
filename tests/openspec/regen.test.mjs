import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { generate, hasInternalFlag, markInternal, regen } from "../tools/openspec/regen.mjs";
import { makeFakeOpenspec, profileText, tempDir, TWELVE_WORKFLOWS } from "./fake-bins.mjs";

const CLI_CALL = "node tests/tools/openspec/cli.mjs archive";
const ARCHIVE_PATHS = [
  ".claude/skills/openspec-archive-change/SKILL.md",
  ".agents/skills/openspec-archive-change/SKILL.md",
  ".omp/skills/openspec-archive-change/SKILL.md",
  ".claude/commands/opsx/archive.md",
  ".omp/commands/opsx-archive.md",
  ".claude/skills/openspec-bulk-archive-change/SKILL.md",
  ".claude/commands/opsx/bulk-archive.md",
  ".omp/commands/opsx-bulk-archive.md",
];
const SYNC_PATHS = [
  ".claude/skills/openspec-sync-specs/SKILL.md",
  ".agents/skills/openspec-sync-specs/SKILL.md",
  ".omp/skills/openspec-sync-specs/SKILL.md",
  ".claude/commands/opsx/sync.md",
  ".omp/commands/opsx-sync.md",
];

function generateFake(workflows = TWELVE_WORKFLOWS, version = "1.14.1") {
  return generate({ bin: makeFakeOpenspec(version), profile: profileText(workflows) });
}

test("twelve workflows give 36 skills, 24 commands, the codex target and the config", () => {
  const { files } = generateFake();
  const paths = [...files.keys()];
  assert.equal(paths.filter((p) => p.endsWith("/SKILL.md")).length, 36);
  assert.equal(paths.filter((p) => p.includes("/commands/")).length, 24);
  assert.ok(files.has(".agents/skills/.openspec-target"));
  assert.ok(files.has("openspec/config.yaml"));
  assert.equal(paths.length, 62);
});

test("files that OpenSpec creates for the project itself are not generated files", () => {
  const { files } = generateFake();
  assert.ok(![...files.keys()].some((p) => p.endsWith(".gitkeep")));
});

test("the profile text reaches OpenSpec through the throwaway config folder only", () => {
  const sentinel = tempDir("xdg");
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = sentinel;
  try {
    const { files } = generateFake(["propose", "archive", "sync"]);
    assert.equal(
      [...files.keys()].filter((p) => p.endsWith("/SKILL.md")).length,
      9,
    );
    assert.equal(existsSync(join(sentinel, "openspec")), false);
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
  }
});

test("every generated SKILL.md gets internal: true and no other file does", () => {
  const { files } = generateFake();
  for (const [path, text] of files) {
    if (path.endsWith("/SKILL.md")) assert.ok(hasInternalFlag(text), path);
    else assert.ok(!text.includes("internal: true"), path);
  }
});

test("archive and bulk-archive skills and commands call the guarded script", () => {
  const { files } = generateFake();
  for (const path of ARCHIVE_PATHS) {
    const text = files.get(path);
    assert.ok(text.includes(CLI_CALL), path);
    assert.ok(!text.includes('mv "<changeRoot>"'), path);
    assert.ok(!text.includes("Then sync with /opsx:sync"), path);
  }
});

test("bulk-archive commits openspec/ after each archive before the next one", () => {
  const { files } = generateFake();
  for (const path of ARCHIVE_PATHS.filter((p) => p.includes("bulk-archive"))) {
    assert.ok(files.get(path).includes("commit `openspec/` before the next one"), path);
  }
});

test("archive guardrails forbid openspec archive, --skip-specs, mv and /opsx:sync", () => {
  const text = generateFake().files.get(ARCHIVE_PATHS[0]);
  for (const forbidden of ["`openspec archive`", "--skip-specs", "--no-validate", "`mv`", "/opsx:sync"]) {
    assert.ok(text.includes(forbidden), forbidden);
  }
});

test("sync skills and commands refuse", () => {
  const { files } = generateFake();
  for (const path of SYNC_PATHS) {
    const text = files.get(path);
    assert.ok(text.includes("main specs change only by archive"), path);
    assert.ok(!text.includes("Edit main specs directly"), path);
  }
});

test("the onboard archive step calls the guarded script", () => {
  const { files } = generateFake();
  for (const path of [".claude/skills/openspec-onboard/SKILL.md", ".omp/commands/opsx-onboard.md"]) {
    const text = files.get(path);
    assert.ok(text.includes(`${CLI_CALL} "<name>"`), path);
    assert.ok(!text.includes("openspec archive \"<name>\" --yes"), path);
    assert.ok(!text.includes("`--yes` answers"), path);
  }
});

test("a patched file keeps its frontmatter, including generatedBy", () => {
  const text = generateFake().files.get(ARCHIVE_PATHS[0]);
  assert.match(text, /^---\nname: openspec-archive-change\n/);
  assert.match(text, /generatedBy: "1.14.1"\n/);
});

test("untouched workflows keep their generated text apart from the flag", () => {
  const text = generateFake().files.get(".claude/skills/openspec-explore/SKILL.md");
  assert.ok(text.includes("Fake explore workflow."));
});

test("markInternal is idempotent and refuses a file without metadata", () => {
  const once = markInternal("---\nname: x\nmetadata:\n  author: a\n---\n\nBody\n");
  assert.equal(markInternal(once), once);
  assert.ok(hasInternalFlag(once));
  assert.throws(() => markInternal("---\nname: x\n---\n\nBody\n"), /metadata/);
});

test("a missing binary is reported by name", () => {
  assert.throws(
    () => generate({ bin: "/nonexistent/openspec", profile: profileText() }),
    /nonexistent\/openspec/,
  );
});

test("a file without frontmatter fails loudly", () => {
  assert.throws(() => markInternal("no frontmatter here"), /frontmatter/);
});

function fixtureRoot() {
  const root = tempDir("root");
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "profile.json"), profileText());
  return root;
}

test("regen writes the files and a pin with the sha256 of each", () => {
  const root = fixtureRoot();
  const bin = makeFakeOpenspec();
  const pin = regen({ root, bin });
  assert.equal(pin.openspec, "1.14.1");
  assert.equal(pin.generatedBy, "1.14.1");
  assert.equal(pin.skills, "1.9.0");
  assert.equal(Object.keys(pin.files).length, 62);
  const onDisk = JSON.parse(readFileSync(join(root, "openspec", "pin.json"), "utf8"));
  assert.deepEqual(onDisk, pin);
  assert.ok(existsSync(join(root, ".claude/commands/opsx/archive.md")));
  assert.equal(existsSync(join(root, "openspec/specs/.gitkeep")), false);
});

test("regen twice leaves identical bytes", () => {
  const root = fixtureRoot();
  const bin = makeFakeOpenspec();
  regen({ root, bin });
  const first = readFileSync(join(root, "openspec", "pin.json"), "utf8");
  regen({ root, bin });
  assert.equal(readFileSync(join(root, "openspec", "pin.json"), "utf8"), first);
});

test("regen keeps the skills version of an existing pin", () => {
  const root = fixtureRoot();
  const bin = makeFakeOpenspec();
  const pin = regen({ root, bin });
  writeFileSync(join(root, "openspec", "pin.json"), `${JSON.stringify({ ...pin, skills: "9.9.9" })}\n`);
  assert.equal(regen({ root, bin }).skills, "9.9.9");
});

test("regen removes a pinned file that OpenSpec no longer generates", () => {
  const root = fixtureRoot();
  const bin = makeFakeOpenspec();
  regen({ root, bin });
  writeFileSync(join(root, "openspec", "profile.json"), profileText(["propose"]));
  regen({ root, bin });
  assert.equal(existsSync(join(root, ".claude/skills/openspec-archive-change/SKILL.md")), false);
  assert.ok(existsSync(join(root, ".claude/skills/openspec-propose/SKILL.md")));
});

test("regen never touches a file outside the generated set", () => {
  const root = fixtureRoot();
  mkdirSync(join(root, ".claude"), { recursive: true });
  writeFileSync(join(root, ".claude", "settings.local.json"), "{}\n");
  regen({ root, bin: makeFakeOpenspec() });
  assert.equal(readFileSync(join(root, ".claude", "settings.local.json"), "utf8"), "{}\n");
});

test("regen without a committed profile says so", () => {
  const root = tempDir("noprofile");
  assert.throws(() => regen({ root, bin: makeFakeOpenspec() }), /profile\.json/);
});

test("regen run from the command line takes the locked openspec and never one that PATH finds", () => {
  const script = fileURLToPath(new URL("../tools/openspec/regen.mjs", import.meta.url));
  const env = { PATH: dirname(makeFakeOpenspec()), GATE_STATE_DIR: tempDir() };
  const result = spawnSync(process.execPath, [script], { encoding: "utf8", env });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /openspec is not installed from its lockfile/);
});
