import { resolve } from "node:path";
import { readCommands } from "../../core/authority/commands.mjs";
import { shippedTables } from "../../core/authority/option-tables.mjs";
import { unwrap } from "../../core/authority/unwrap.mjs";
import { checkPush } from "../../core/secrets/pushscan.mjs";
import { createGit } from "../../core/worktrees/git.mjs";
import { resolveRepository } from "../../core/worktrees/repository.mjs";
import { readRegularFile } from "../hook-files.mjs";

const UNREADABLE = new Set(["depth-exceeded", "unresolved-carrier", "unparsable"]);
const NAMES_A_PUSH = /(^|[^\w-])push([^\w-]|$)/;
const TAKES_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix", "--attr-source"]);
const OWN_REPOSITORY = /^--(git-dir|work-tree)(=|$)/;
const PUSH_SETTING = /^(remote|push|branch|url)\./i;

const folderOf = (cwd, dirs) => dirs.reduce((folder, dir) => resolve(folder, dir), cwd);

function aliasReader(git, cwd) {
  return (dirs) => {
    const result = git.run(folderOf(cwd, dirs), ["config", "--get-regexp", "^alias\\."]);
    if (result.status === 0) return result.stdout;
    return result.status === 1 ? "" : null;
  };
}

function settingOf(word, value) {
  if (word === "-c" || word === "--config-env") return value;
  if (word.startsWith("--config-env=")) return word.slice("--config-env=".length);
  return /^-c./.test(word) ? word.slice(2) : "";
}

const valueOf = (word) => word.value;

function pushOf(words, cwd) {
  let folder = cwd;
  let own = false;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const value = TAKES_VALUE.has(word) ? (words[(i += 1)] ?? "") : "";
    if (word === "-C") folder = resolve(folder, value);
    else if (word.startsWith("-")) own ||= OWN_REPOSITORY.test(word) || PUSH_SETTING.test(settingOf(word, value));
    else return word === "push" ? { words: ["git", "push", ...words.slice(i + 1)], cwd: folder, own } : null;
  }
  return null;
}

function pushesIn(units, cwd) {
  const tables = shippedTables();
  const pushes = [];
  for (const unit of units) {
    for (const segment of unit.call?.segments ?? []) {
      for (const command of readCommands(segment, tables)) {
        if (command.tool !== "git") continue;
        const words = [...command.global.words.map(valueOf), ...(command.verb === null ? [] : [command.verb]), ...command.args.map(valueOf)];
        const push = pushOf(words, cwd);
        if (push !== null) pushes.push(push);
      }
    }
  }
  return pushes;
}

export async function judgePush({ call, kit, ports }) {
  if (call.kind !== "shell" || typeof call.text !== "string" || typeof call.cwd !== "string") return null;
  const git = createGit({ exec: ports.exec });
  const { units, unresolved } = unwrap(call.text, {
    cwd: call.cwd,
    readScript: ports.readScript ?? readRegularFile,
    readGitAliases: ports.readGitAliases ?? aliasReader(git, call.cwd),
    readGhAliases: ports.readGhAliases ?? (() => null),
  });
  const pushes = pushesIn(units, call.cwd);
  if (pushes.some((push) => push.own)) return { d: "deny", r: kit.texts.hiddenPush };
  for (const push of pushes) {
    const repo = resolveRepository({ git, cwd: push.cwd });
    if (repo === null) continue;
    const result = await checkPush({
      exec: ports.exec, cwd: push.cwd, words: push.words, texts: kit.texts, masker: kit.masker, home: kit.home, atomic: kit.atomic,
      root: repo.root, repo: repo.id, clock: kit.now, deadlineMs: kit.deadlineMs, startedAt: kit.startedAt,
    });
    if (result.decision === "deny") return { d: "deny", r: result.reason };
  }
  const hidden = unresolved.some((entry) => UNREADABLE.has(entry.code)) && NAMES_A_PUSH.test(call.text);
  return hidden ? { d: "deny", r: kit.texts.hiddenPush } : null;
}
