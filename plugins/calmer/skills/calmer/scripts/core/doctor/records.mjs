import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { collectGitConfigFiles, writeGitConfigRecord } from "../authority/git-config-record.mjs";
import { MISSING_RECORD_LINE, NO_PS_LINE, PS_CANDIDATES, findOnPath, firstRecordPs, isRunnable, recordTools } from "../init/records.mjs";
import { nodePathFile, toolPathsFile } from "../paths.mjs";
import { fail, ok, warn } from "./lines.mjs";

export const ACCOUNT_LINE = "Calmer cannot find the home folder of this account, because the account database has no entry for it. Run Calmer as a named user that has a home folder.";
const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

const rootsOf = (ports) => ports.pathRoots ?? [tmpdir(), ports.repoRoot].filter(Boolean);
const candidatesOf = (ports) => ports.psCandidates ?? PS_CANDIDATES;
const standardPs = (ports) => candidatesOf(ports).filter(isRunnable).map(real);
const removeHint = (file) => `If you changed it on purpose, remove ${file} in a terminal and run calmer doctor.`;
const differs = (tool, onPath, recorded, file) => `The ${tool} on the PATH is ${onPath} but Calmer recorded ${recorded}. ${removeHint(file)}`;
const psFromPathLine = (path) => `Calmer recorded the ps program that your PATH finds, because this machine has no /bin/ps and no /usr/bin/ps. Calmer runs ps to see whether another program started the client. A program that someone put on your PATH under the name ps before this first calmer doctor would have been recorded. Check that ${path} is the real ps. If it is not, remove state/tool-paths in a terminal, put the real ps on your PATH and run calmer doctor again.`;
const psOtherLine = (recorded, path) => `Calmer uses the ps program ${recorded}. Your PATH finds another one, ${path}, which Calmer does not use. If ${recorded} is not the real ps, remove state/tool-paths in a terminal and run calmer doctor again.`;

async function recordGitConfig(ports) {
  try {
    ports.exec.binary("git");
    const git = (args, cwd) => ports.exec.run("git", args, { cwd });
    const query = { git, cwd: ports.cwd, account: ports.account, exists: ports.exists };
    if (collectGitConfigFiles(query).length > 0) await writeGitConfigRecord({ atomic: ports.atomic, home: ports.home, ...query });
  } catch {
    return;
  }
}

export async function ensureRecords(ports) {
  if (ports.home === null || ports.account === null || ports.isTerminal !== true) return null;
  const step = await recordTools({ home: ports.home, env: ports.env, atomic: ports.atomic, roots: rootsOf(ports), candidates: candidatesOf(ports), ...(ports.probe === undefined ? {} : { probe: ports.probe }) });
  await recordGitConfig(ports);
  return step;
}

export function readRecords(ports) {
  const tools = ports.atomic.readKind("tool-paths", toolPathsFile(ports.home));
  const node = ports.atomic.readKind("node-path", nodePathFile(ports.home));
  const recorded = tools.status === "ok" ? Object.fromEntries(Object.entries(tools.value).filter(([key]) => key !== "v")) : null;
  return { tools: recorded, node: node.status === "ok" ? String(node.text).trim() : null };
}

function pathTool(tool, recorded, ports) {
  const onPath = findOnPath(tool, ports.env.PATH ?? "", rootsOf(ports));
  if (!isRunnable(recorded)) return [fail(`records.${tool}`, `Calmer recorded ${tool} at ${recorded}, but it is missing or not executable. ${removeHint("state/tool-paths")}`)];
  return onPath !== null && onPath !== real(recorded) ? [fail(`records.${tool}`, differs(tool, onPath, recorded, "state/tool-paths"))] : [];
}

function psLines(ports, recorded) {
  const onPath = findOnPath("ps", ports.env.PATH ?? "", rootsOf(ports));
  if (!isRunnable(recorded)) return [fail("records.ps", `Calmer recorded ps at ${recorded}, but it is missing or not executable. ${removeHint("state/tool-paths")}`)];
  const own = real(recorded);
  if (standardPs(ports).includes(own)) return onPath !== null && onPath !== own ? [warn("records.ps", psOtherLine(recorded, onPath))] : [];
  if (onPath !== null && onPath !== own) return [fail("records.ps", differs("ps", onPath, recorded, "state/tool-paths"))];
  return [warn("records.ps", psFromPathLine(recorded))];
}

function missingLines(ports) {
  const noPs = firstRecordPs({ candidates: candidatesOf(ports), pathValue: ports.env.PATH ?? "", roots: rootsOf(ports) }) === null;
  return [noPs ? fail("records.ps", NO_PS_LINE) : warn("records", MISSING_RECORD_LINE)];
}

function unrecorded(tool, ports) {
  const onPath = findOnPath(tool, ports.env.PATH ?? "", rootsOf(ports));
  return onPath === null ? [] : [warn(`records.${tool}`, `Calmer has not recorded ${tool} yet, although your PATH finds ${onPath}, so it cannot tell whether that ${tool} changed. Run calmer doctor in your own terminal to record it.`)];
}

const nameList = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

function compare(ports, found) {
  const lines = [];
  if (found.node !== null) {
    const onPath = findOnPath("node", ports.env.PATH ?? "", rootsOf(ports));
    if (!isRunnable(found.node)) lines.push(fail("records.node", `Calmer recorded node at ${found.node}, but it is missing or not executable, so the hook cannot start. ${removeHint("state/node-path")}`));
    else if (onPath !== null && onPath !== real(found.node)) lines.push(fail("records.node", differs("node", onPath, found.node, "state/node-path")));
  }
  for (const tool of ["git", "gh"]) lines.push(...(found.tools?.[tool] === undefined ? unrecorded(tool, ports) : pathTool(tool, found.tools[tool], ports)));
  if (found.tools?.ps !== undefined) lines.push(...psLines(ports, found.tools.ps));
  return lines;
}

export function recordLines(ports) {
  if (ports.account === null) return [fail("records.account", ACCOUNT_LINE)];
  if (ports.home === null) return [];
  const found = readRecords(ports);
  if (found.tools === null || found.node === null) return missingLines(ports);
  const problems = compare(ports, found);
  if (problems.length > 0) return problems;
  const fresh = ports.recordsStep?.status === "written" ? [`recorded just now: ${ports.recordsStep.wrote.join(", ")}`] : [];
  const details = [...fresh, `node: ${found.node}`, ...Object.entries(found.tools).map(([tool, path]) => `${tool}: ${path}`)];
  return [ok("records", `Records: ${nameList(["node", ...["git", "gh", "ps"].filter((tool) => found.tools[tool] !== undefined)])} match your PATH`, details)];
}
