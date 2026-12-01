import { launchEnvironmentLines } from "../context/session.mjs";
import { scanLines } from "../harness-scan/report.mjs";
import { lockSentence } from "../init/cards.mjs";
import { codexRulesLines } from "../init/codex-rules.mjs";
import { NOT_FROM_CLIENT } from "../init/home.mjs";
import { CLOSED_ANSWERS, lockAnswers } from "../init/lock-lines.mjs";
import { MISSING_RECORD_LINE } from "../init/records.mjs";
import { tokenClassLine } from "../init/token-line.mjs";
import { readSentinel, toolPathsFile } from "../paths.mjs";

function setupLines({ account, home, atomic, registry, layers }) {
  const answers = lockAnswers({ registry, layers });
  const opened = Object.values(answers).some((answer) => !CLOSED_ANSWERS.includes(answer));
  const sentinel = readSentinel(account);
  const record = home == null ? { status: "missing" } : atomic.readKind("tool-paths", toolPathsFile(home));
  return [
    { id: "init-locks", level: opened ? "warn" : "ok", message: lockSentence(answers) },
    sentinel.state === "ok" ? { id: "init-home", level: "ok", message: `Calmer keeps its settings in ${sentinel.home}.` } : { id: "init-home", level: "fail", message: NOT_FROM_CLIENT },
    record.status === "ok" ? { id: "init-records", level: "ok", message: "Calmer has recorded where node, git, gh and ps are." } : { id: "init-records", level: "warn", message: MISSING_RECORD_LINE },
  ];
}

export function initHarnessChecks({
  registry, layers, home, atomic, scan = null, topics = [], roots = { account: "", repoRoot: null }, answeredKeys = [], all = false,
  codexRules = null, env = null, account = "", guard, tokenPrefix,
} = {}) {
  const lines = registry === undefined ? [] : setupLines({ account, home, atomic, registry, layers });
  if (scan !== null) lines.push(...scanLines({ result: scan, topics, roots, answeredKeys, all }));
  if (codexRules !== null) lines.push(...codexRulesLines(codexRules));
  if (env !== null) lines.push(...launchEnvironmentLines({ env, account, guard }).map((message) => ({ id: "launch-environment", level: "warn", message })));
  if (tokenPrefix !== undefined) lines.push({ id: "token", level: "ok", message: tokenClassLine(tokenPrefix) });
  return lines;
}
