import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const VERSION = "2.0.0";

const DESCRIPTION = "Makes parallel AI agent work calmer for Claude Code, Codex and OMP.";
const FILE_TOKEN = /(?:^|\s)((?:[\w.-]+\/)+[\w.-]+\.mjs)(?=\s|$)/g;
const LAUNCHER = "skills/calmer/scripts/clients/launcher.sh";

export const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const SCRIPTS = {
  test: 'node --test "tests/**/*.test.mjs"',
  check: "node tests/tools/gate/check.mjs",
  mutate: "node tests/mutation/run.mjs",
  record: "node tests/tools/gate/record.mjs",
  merge: "node tests/tools/gate/merge.mjs",
  "openspec:check": "node tests/tools/openspec/cli.mjs check",
  "secrets:refresh": "node tests/tools/secrets/refresh.mjs",
  "validate:release": "node plugins/calmer/skills/calmer/scripts/calmer.mjs validate release",
  evals: "node evals/run.mjs",
  "e2e:clients": "node e2e/clients/run.mjs",
  "e2e:live": "node e2e/live/run.mjs",
};

const scriptFiles = () => Object.fromEntries(
  Object.values(SCRIPTS).flatMap((command) => [...command.matchAll(FILE_TOKEN)].map((match) => [match[1], ""])),
);

const hooks = (variable) => json({ hooks: { SessionStart: [{ hooks: [{ type: "command", command: `"${variable}/${LAUNCHER}" --client x --event session` }] }] } });

export const manifest = (version) => json({ name: "calmer", version, description: DESCRIPTION });

export function goodFiles(version = VERSION) {
  return {
    "package.json": json({
      name: "@ctxr/calmer",
      version,
      license: "MIT",
      homepage: "https://github.com/ctxr-dev/calmer",
      repository: { type: "git", url: "git+https://github.com/ctxr-dev/calmer.git" },
      bugs: { url: "https://github.com/ctxr-dev/calmer/issues" },
      files: ["plugins/calmer"],
      scripts: SCRIPTS,
    }),
    "plugins/calmer/package.json": json({ name: "calmer", version, omp: { extensions: ["./omp/extension.js"] } }),
    "plugins/calmer/.claude-plugin/plugin.json": manifest(version),
    "plugins/calmer/.codex-plugin/plugin.json": json({ name: "calmer", version, description: DESCRIPTION, skills: "./skills/", hooks: "./hooks/codex-hooks.json" }),
    "plugins/calmer/hooks/hooks.json": hooks("${CLAUDE_PLUGIN_ROOT}"),
    "plugins/calmer/hooks/codex-hooks.json": hooks("${PLUGIN_ROOT}"),
    [`plugins/calmer/${LAUNCHER}`]: "",
    "plugins/calmer/omp/extension.js": "",
    ".claude-plugin/marketplace.json": json({
      name: "calmer",
      plugins: [{ name: "calmer", source: { source: "git-subdir", url: "https://github.com/ctxr-dev/calmer.git", path: "plugins/calmer", ref: `v${version}` } }],
    }),
    ".agents/plugins/marketplace.json": json({
      name: "calmer",
      plugins: [{ name: "calmer", source: { source: "local", path: "./plugins/calmer" } }],
    }),
    "CHANGELOG.md": `# Changelog\n\n## [Unreleased]\n\n## [${version}] - 2026-12-01\n\n### Changed\n\n- Calmer replaces the old plugin.\n`,
    ...scriptFiles(),
  };
}

export function makeRoot(t, overrides = {}, version) {
  const root = mkdtempSync(join(tmpdir(), "calmer-release-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries({ ...goodFiles(version), ...overrides })) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}
