import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COMMANDS_DIR } from "../../../../plugins/calmer/skills/calmer/scripts/calmer.mjs";

const COMMANDS = Object.freeze([
  { label: "init --menu --json", schema: "init-menu.schema.json", argv: ["init", "--menu", "--json"] },
  { label: "init --categories pull-requests --questions --json", schema: "init-questions.schema.json", argv: ["init", "--categories", "pull-requests", "--questions", "--json"] },
]);

function configuredAccount() {
  const account = realpathSync(mkdtempSync(join(tmpdir(), "calmer-real-output-")));
  const home = join(account, ".calmer");
  mkdirSync(home, { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), `${home}\n`);
  return account;
}

async function emit(printed, account, { label, schema, argv }) {
  const hermetic = (base) => ({ ...base, account, env: {}, isTerminal: false, ancestor: null, identity: null, facts: {}, repoRoot: null, mask: (text) => text });
  const { exit, lines } = await printed(COMMANDS_DIR, argv, hermetic);
  if (lines.length !== 1) return { label, schema, problems: [`printed ${lines.length} lines instead of one envelope`] };
  return { label, schema, envelope: JSON.parse(lines[0]), problems: exit === 0 ? [] : [`exit ${exit} instead of 0`] };
}

export async function initEmissions(printed) {
  const account = configuredAccount();
  try {
    const emissions = [];
    for (const command of COMMANDS) emissions.push(await emit(printed, account, command));
    return emissions;
  } finally {
    rmSync(account, { recursive: true, force: true });
  }
}
