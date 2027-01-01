import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadRows } from "../../../plugins/calmer/skills/calmer/scripts/core/drift/contracts.mjs";
import { SKILL_DIR, tmpDir } from "./tmp.mjs";

const HELP_WORDS = Object.freeze({
  claude: "install uninstall disable update marketplace --bare --settings --setting-sources --dangerously-skip-permissions --permission-mode --scope",
  codex: "add remove marketplace --disable --config --profile --dangerously-bypass-hook-trust --dangerously-bypass-approvals-and-sandbox --ask-for-approval --ref <SOURCE>",
  omp: "install uninstall disable upgrade marketplace --no-extensions --no-tools --no-rules --no-context-files --approval-mode --auto-approve --plan-yolo",
});
const VERSION_TEXT = Object.freeze({ claude: (version) => `${version} (Claude Code)`, codex: (version) => `codex-cli ${version}`, omp: (version) => `omp/${version}` });

export const CLIENTS = Object.freeze(["claude", "codex", "omp"]);
export const CONTRACT_ROWS = loadRows(join(SKILL_DIR, "assets", "contracts"));

const threeParts = (version) => [...version.split("."), "0", "0"].slice(0, 3).join(".");

export function floorOf(client) {
  const row = CONTRACT_ROWS.find((found) => found.id === `${client}.version`);
  return threeParts(row.expect.version.min);
}

export const versionText = (client, version) => VERSION_TEXT[client](version);

export function writeClient(dir, client, version) {
  const path = join(dir, client);
  writeFileSync(path, `#!/bin/sh\nif [ "$1" = "--version" ]; then\n  echo '${versionText(client, version)}'\n  exit 0\nfi\necho '${HELP_WORDS[client]}'\nexit 0\n`);
  chmodSync(path, 0o755);
  return path;
}

export function clientShims(t, versions) {
  const bin = tmpDir(t, "clients-");
  const quiet = tmpDir(t, "quiet-tmp-");
  for (const [client, version] of Object.entries(versions)) writeClient(bin, client, version);
  return { bin, quiet };
}
