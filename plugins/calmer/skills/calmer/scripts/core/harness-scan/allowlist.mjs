import { join } from "node:path";

export const MAX_FILE_BYTES = 262144;
export const MAX_FILES = 400;
export const TEXT_EXTENSION = /\.(?:md|mdc|txt)$/i;
const CREDENTIAL_NAME = /(?:^|[._-])(?:env|netrc|npmrc|credentials?|secrets?|passwords?|id_rsa|id_ed25519)(?:$|[._-])|^auth\.json$|\.(?:pem|key|p12|pfx|kdbx)$/i;

export const isCredentialName = (name) => CREDENTIAL_NAME.test(name);

export const EXCLUSIONS = Object.freeze([
  "every folder of a client home that is not on the list (Calmer never walks ~/.agents, ~/.claude, ~/.omp or ~/.codex)",
  "credential files, and any file whose name looks like one (.env, .netrc, .npmrc, credentials, secrets, keys, certificates)",
  "symbolic links",
  `files over ${MAX_FILE_BYTES / 1024} KB, and files that are not plain text (.md, .mdc, .txt)`,
  "rules that live in places Calmer does not look, such as an editor's own settings or a team wiki",
]);

const AGENT_FOLDERS = Object.freeze(["rules", "skills", "agents", "commands"]);
const REPO_HOMES = Object.freeze([".agents", ".claude", ".omp"]);
const REPO_FILES = Object.freeze([
  "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md", "pull_request_template.md", "PULL_REQUEST_TEMPLATE.md", ".github/pull_request_template.md",
  ".github/PULL_REQUEST_TEMPLATE.md", "docs/pull_request_template.md", "docs/PULL_REQUEST_TEMPLATE.md", "commitlint.config.js", "commitlint.config.cjs",
  "commitlint.config.mjs", "commitlint.config.ts", ".commitlintrc", ".commitlintrc.json", ".commitlintrc.yml", ".commitlintrc.yaml", ".commitlintrc.js",
  ".commitlintrc.cjs",
]);

const entry = (path, kind, where) => Object.freeze({ path, kind, where });
const folders = (base, names, where) => names.map((name) => entry(join(base, name), name.endsWith("skills") ? "skills" : "folder", where));

export function allowlist({ account, repoRoot = null, skillFiles = [] }) {
  const user = [
    ...folders(join(account, ".agents"), AGENT_FOLDERS, "user"),
    entry(join(account, ".claude", "CLAUDE.md"), "file", "user"),
    ...folders(join(account, ".claude"), ["rules", "skills", "commands"], "user"),
    ...folders(join(account, ".omp", "agent"), ["rules", "skills", "managed-skills", "commands"], "user"),
    entry(join(account, ".codex", "AGENTS.md"), "file", "user"),
    ...skillFiles.filter((path) => /(?:^|\/)SKILL\.md$/.test(path)).map((path) => entry(path, "file", "plugin")),
  ];
  if (repoRoot === null) return user;
  const repo = [
    ...REPO_FILES.map((file) => entry(join(repoRoot, file), "file", "repo")),
    entry(join(repoRoot, ".github", "PULL_REQUEST_TEMPLATE"), "folder", "repo"),
    ...REPO_HOMES.flatMap((home) => [
      entry(join(repoRoot, home, "AGENTS.md"), "file", "repo"),
      entry(join(repoRoot, home, "CLAUDE.md"), "file", "repo"),
      ...folders(join(repoRoot, home), AGENT_FOLDERS, "repo"),
    ]),
  ];
  return [...user, ...repo];
}
