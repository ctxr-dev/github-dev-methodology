import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const IDENTITY = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

export function writeTree(root, files) {
  for (const [relativePath, content] of Object.entries(files)) {
    const target = join(root, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

export function makeTree(t, files = {}) {
  const root = mkdtempSync(join(tmpdir(), "g1-guards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeTree(root, files);
  return root;
}

export function git(root, ...args) {
  return execFileSync("git", [...IDENTITY, ...args], { cwd: root, env: GIT_ENV, encoding: "utf8" }).trim();
}

export function commitAll(root, message) {
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", message);
}

export function makeRepo(t, files = {}) {
  const root = makeTree(t, files);
  git(root, "init", "-q", "-b", "main");
  commitAll(root, "base");
  return root;
}

export function ownershipJson({ capabilities = [], prefixes = [], wave = 1, needs = [] } = {}) {
  return `${JSON.stringify({ capabilities, prefixes, wave, needs }, null, 2)}\n`;
}

export function listsJson({ handoff = [], ownerMerge = [] } = {}) {
  return `${JSON.stringify({ handoff, ownerMerge }, null, 2)}\n`;
}

export function ownershipFiles(entries, lists = {}) {
  const files = { "openspec/ownership/_lists.json": listsJson(lists) };
  for (const [id, entry] of Object.entries(entries)) {
    files[`openspec/ownership/${id}.json`] = ownershipJson(entry);
  }
  return files;
}

export const SEEDED_OWNERSHIP = {
  "w0-a": {
    wave: 0,
    prefixes: ["tests/fixtures/live/api", "tests/tools/fetch-schema.mjs", "tests/tools/classify-operations.mjs"],
  },
  "w0-c": {
    wave: 0,
    prefixes: [
      "tests/fixtures/live/clients",
      "tests/fixtures/live/exit-table.md",
      "tests/tools/dev/omp-install.mjs",
      "tests/tools/wave0/exit-table.mjs",
      "tests/dev/omp-install.test.mjs",
    ],
  },
  "w0-g": { wave: 0, prefixes: ["tests/fixtures/live/git"] },
  "process-tooling": {
    wave: -1,
    capabilities: ["process/guards-text", "process/archive-chain"],
    prefixes: [
      "tests/tools/openspec",
      "tests/openspec",
      "tests/tools/gate",
      "tests/tools/dev/bootstrap.mjs",
      "tests/dev/bootstrap.test.mjs",
      "openspec/ownership/process-tooling.json",
    ],
  },
  "skill-surfaces": {
    wave: 3,
    capabilities: ["clients/skill"],
    prefixes: ["plugins/calmer/skills/calmer/SKILL.md", "plugins/calmer/skills/calmer/references"],
  },
  "contribute-fix-back": {
    wave: 4,
    capabilities: ["contribute/flow"],
    prefixes: ["plugins/calmer/skills/calmer/SKILL.md", "commands/contribute.mjs"],
    needs: ["skill-surfaces"],
  },
};

export const SEEDED_HANDOFF = [
  {
    path: "plugins/calmer/skills/calmer/SKILL.md",
    from: "skill-surfaces",
    to: "contribute-fix-back",
    after: "skill-surfaces",
  },
];

export const SEEDED_LISTS = { handoff: SEEDED_HANDOFF, ownerMerge: ["openspec/ownership/**"] };

export function seededOwnershipFiles(extra = {}, lists = SEEDED_LISTS) {
  return ownershipFiles({ ...SEEDED_OWNERSHIP, ...extra }, lists);
}
