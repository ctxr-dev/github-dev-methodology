import { launchEnvironmentLines } from "../context/session.mjs";
import { scanLines } from "../harness-scan/report.mjs";
import { codexRulesLines } from "../init/codex-rules.mjs";
import { tokenClassLine } from "../init/token-line.mjs";

export function initHarnessChecks({ scan = null, topics = [], roots = { account: "", repoRoot: null }, answeredKeys = [], all = false, codexRules = null, env = null, account = "", guard, tokenPrefix } = {}) {
  const lines = [];
  if (scan !== null) lines.push(...scanLines({ result: scan, topics, roots, answeredKeys, all }));
  if (codexRules !== null) lines.push(...codexRulesLines(codexRules));
  if (env !== null) lines.push(...launchEnvironmentLines({ env, account, guard }).map((message) => ({ id: "launch-environment", level: "warn", message })));
  if (tokenPrefix !== undefined) lines.push({ id: "token", level: "ok", message: tokenClassLine(tokenPrefix) });
  return lines;
}
