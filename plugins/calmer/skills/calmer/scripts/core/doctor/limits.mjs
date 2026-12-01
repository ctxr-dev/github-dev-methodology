import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ok } from "./lines.mjs";
import { clientName } from "./text.mjs";

const SAMPLE = { changed: true, value: { content: [], details: {}, isError: false } };
const ANY_CLIENT = Object.freeze([
  "A hook-off switch in a file or in managed policy of a client is not visible to the guard.",
  "The hook timing budgets hold on a quiet machine; a loaded machine can exceed them.",
  "A client keeps an unmasked copy of a large result on disk (Claude tool-results files, OMP session artifacts and details). A secret in the part of a long output that the client cut stays in that copy, and the model reads it only through a masked Read result.",
]);
const OMP_LIMITS = Object.freeze([
  "OMP: an eval cell runs shell commands that no tool_call event shows, and an extension that loads after Calmer (-e, config.yml) can change a call after Calmer allowed it. What holds against that is on the server: a token with no merge, admin or default-branch write, and rulesets.",
  "OMP: the output of omp with a project extensions list or disabledExtensions is not visible to the guard.",
]);
const FOLDER_LIMIT = "A folder that a program changes for itself (make -C or npm --prefix) is not followed.";
const folderClause = (name) => `${name}: its shell keeps its folder between calls while its hook is not told, so a cd below the session folder is not followed: a relative path is read against the folder where the session started, and the settings of the repository of that folder apply.`;
const RUN_TIME_PARTS = "the git config files of state/git-config-files, the recorded paths of node, git, gh and ps, the catalog that catalogPath names on OMP and a client home that its variable moves";

const canReplaceResult = (adapter) => {
  try {
    return Object.keys(adapter.resultOutput(SAMPLE, adapter.facts.resultEvent) ?? {}).length > 0;
  } catch {
    return false;
  }
};

export function maskingLines(adapters) {
  return adapters.flatMap((adapter) => {
    const name = clientName(adapter.id);
    const facts = adapter.facts;
    if (facts.resultEvent === null) return [`${name} has no result hook, so no result is masked there.`];
    const lines = [];
    if (!canReplaceResult(adapter)) lines.push(`${name} ignores a replaced result (updatedToolOutput and updatedMCPToolOutput), so no shell, patch or MCP result is masked there.`);
    if (facts.failedCallEvent === null || facts.failedCallMask !== true) lines.push(`The output of a failed call is not masked on ${name}.`);
    return lines;
  });
}

export function uncoveredRows(assetsDir, read = readFileSync) {
  try {
    return JSON.parse(read(join(assetsDir, "guard", "protected-paths.json"), "utf8")).entries.map((entry) => entry.id).sort();
  } catch {
    return [];
  }
}

export function limitLines(ports) {
  const adapters = [...ports.clients.values()];
  const rows = uncoveredRows(ports.assetsDir, ports.read);
  const hasOmp = adapters.some((adapter) => adapter.id === "omp");
  const details = [
    ...(hasOmp ? OMP_LIMITS : []),
    ...maskingLines(adapters),
    ...ANY_CLIENT,
    FOLDER_LIMIT,
    ...adapters.filter((adapter) => adapter.shellKeepsCwd === true && adapter.payloadCwdFollows !== true).map((adapter) => folderClause(clientName(adapter.id))),
    `Not covered while the hook is broken: the rows of the protected paths${rows.length > 0 ? ` (${rows.join(", ")})` : ""} and the part of the protected set that is read at run time: ${RUN_TIME_PARTS}.`,
  ];
  return [ok("limits", `Limits: ${details.length} things that no hook closes; calmer doctor --all lists them`, details)];
}
