import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkGuardData, loadGuardData } from "../authority/guard-data.mjs";
import { collectGitConfigFiles, compareGitConfigRecord, loadGitConfigRecord } from "../authority/git-config-record.mjs";

const RANK = { ok: 0, warn: 1, fail: 2 };

function guardLine(dataDir, read) {
  try {
    const data = loadGuardData(dataDir, read);
    const problems = checkGuardData(data);
    const rows = data.remoteRefs.forms.length + data.sendForms.forms.length + data.protectedPaths.entries.length;
    if (problems.length === 0) return { level: "ok", text: "guard data: " + Object.keys(data).length + " files and " + rows + " rows agree with their cases" };
    return { level: "fail", text: "guard data: " + problems.length + " problems, the first is " + problems[0] };
  } catch (error) {
    return { level: "fail", text: error.message };
  }
}

function recordLine({ atomic, home, git, cwd, account, exists }) {
  const record = loadGitConfigRecord({ atomic, home });
  if (record.status === "missing") return { level: "fail", text: "git config files: the record is missing, so the config files of git are not protected" };
  if (record.status === "unreadable") return { level: "fail", text: "git config files: the record cannot be read, so the config files of git are not protected" };
  const same = compareGitConfigRecord(record, collectGitConfigFiles({ git, cwd, account, exists }));
  if (same.same) return { level: "ok", text: "git config files: the record names " + record.files.length + " files and git reports the same" };
  return { level: "fail", text: "git config files: the record differs from what git reports now (" + same.added.length + " new, " + same.removed.length + " gone)" };
}

export function authorityCheck({ dataDir, atomic, home, git, cwd, account, exists = existsSync, read = readFileSync }) {
  const found = [guardLine(dataDir, read), recordLine({ atomic, home, git, cwd, account, exists })];
  const level = found.reduce((worst, line) => (RANK[line.level] > RANK[worst] ? line.level : worst), "ok");
  const lines = found.map((line) => line.text);
  return { id: "authority", level, message: lines.join("\n"), lines };
}

function gitWorks(exec) {
  try {
    exec.binary("git");
    return true;
  } catch (error) {
    if (error?.name === "ExecRefused") return false;
    throw error;
  }
}

const UNRECORDED_GIT = "git config files: not compared, because Calmer has not recorded git yet; run calmer doctor in your own terminal once";

export function doctorChecks(ports) {
  if (ports.home === null) return [];
  if (!gitWorks(ports.exec)) return [{ id: "authority", level: "warn", message: UNRECORDED_GIT }];
  const { dataDir = join(ports.assetsDir, "guard") } = ports;
  const git = (args, cwd) => ports.exec.run("git", args, { cwd });
  const { id, level, lines } = authorityCheck({ dataDir, atomic: ports.atomic, home: ports.home, git, cwd: ports.cwd, account: ports.account, exists: ports.exists, read: ports.read });
  return [{ id, level, message: lines.join("; "), details: lines }];
}
