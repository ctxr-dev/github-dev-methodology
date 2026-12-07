import { isActive } from "../config/activation.mjs";
import { scanLines } from "../harness-scan/report.mjs";
import { scanHarness } from "../harness-scan/scan.mjs";
import { loadTopics } from "../harness-scan/topics.mjs";
import { lockSentence, notSetUpLockSentence } from "../init/cards.mjs";
import { CLOSED_ANSWERS, enforcedLockAnswers, lockAnswers } from "../init/lock-lines.mjs";

const NOT_SET_UP_HERE = "not set up here: run calmer init";

function lockLineOf({ registry, layers, repoSetUp }) {
  if (repoSetUp === false) return { id: "init-locks", level: "ok", message: notSetUpLockSentence(enforcedLockAnswers({ registry, layers })) };
  const answers = lockAnswers({ registry, layers });
  const opened = Object.values(answers).some((answer) => !CLOSED_ANSWERS.includes(answer));
  return { id: "init-locks", level: opened ? "warn" : "ok", message: lockSentence(answers) };
}

function setupLines(input) {
  return [lockLineOf(input), ...(input.repoSetUp === false ? [{ id: "init-repo", level: "warn", message: NOT_SET_UP_HERE }] : [])];
}

export function initHarnessChecks({ registry, layers, scan = null, topics = [], roots = { account: "", repoRoot: null }, answeredKeys = [], all = false, repoSetUp } = {}) {
  const lines = registry === undefined ? [] : setupLines({ registry, layers, repoSetUp });
  if (scan !== null) lines.push(...scanLines({ result: scan, topics, roots, answeredKeys, all }));
  return lines;
}

export function doctorChecks(ports) {
  const { layers } = ports.layersRead;
  const topics = loadTopics();
  const roots = { account: ports.account, repoRoot: ports.repoRoot };
  const scan = scanHarness({ account: ports.account, repoRoot: ports.repoRoot, skillFiles: ports.skillFiles ?? [], topics });
  const answeredKeys = layers.flatMap((layer) => Object.keys(layer.set ?? {}));
  const repoLayer = layers.find((layer) => String(layer.scope).startsWith("repo"));
  const repoSetUp = ports.identity == null ? undefined : isActive(repoLayer);
  return initHarnessChecks({ registry: ports.registry, layers, scan, topics, roots, answeredKeys, all: ports.all, repoSetUp });
}
