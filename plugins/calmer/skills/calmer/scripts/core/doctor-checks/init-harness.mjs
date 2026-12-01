import { CLOSED_ANSWERS, lockAnswers } from "../init/lock-lines.mjs";
import { lockSentence } from "../init/cards.mjs";
import { NOT_FROM_CLIENT } from "../init/home.mjs";
import { MISSING_RECORD_LINE } from "../init/records.mjs";
import { readSentinel, toolPathsFile } from "../paths.mjs";

export function initHarnessChecks({ account, home, atomic, registry, layers }) {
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
