import { resolve } from "node:path";
import { readCommands } from "../../core/authority/commands.mjs";
import { shippedTables } from "../../core/authority/option-tables.mjs";
import { unwrap } from "../../core/authority/unwrap.mjs";
import { identityOf, repoId } from "../../core/identity.mjs";
import { checkPush } from "../../core/secrets/pushscan.mjs";
import { createGit } from "../../core/worktrees/git.mjs";
import { resolveRepository } from "../../core/worktrees/repository.mjs";
import { readRegularFile } from "../hook-files.mjs";
import { planFolders, whereOf, withGitDirs } from "./push-folders.mjs";

const UNREADABLE = new Set(["depth-exceeded", "unresolved-carrier", "unparsable"]);
const NAMES_A_PUSH = /(^|[^\w-])push([^\w-]|$)/;
const TAKES_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix", "--attr-source"]);
const OWN_REPOSITORY = /^--(git-dir|work-tree)(=|$)/;
const PUSH_SETTING = /^(remote|push|branch|url)\./i;
const OWN_REPOSITORY_VARIABLES = new Set(["GIT_DIR", "GIT_WORK_TREE"]);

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

function wordsOf(command) {
  const verb = command.verb === null ? [] : [{ value: command.verb }];
  return [...command.global.words, ...verb, ...command.args];
}

const PUSH_VERBS = new Set(["push", "send-pack"]);

function verbPush(verb, rest, context, found) {
  if (PUSH_VERBS.has(verb)) return { words: ["git", verb, ...rest.map(valueOf)], ...found };
  const { tables, text, strict } = context;
  const known = tables.git.verbs.has(verb) || tables.git.builtins.has(verb);
  return known || !strict || !NAMES_A_PUSH.test(text) ? null : { words: ["git", "push"], dirs: [], own: true };
}

function repositoryWithoutWorkTree(git, cwd) {
  const gitDir = git.text(cwd, ["rev-parse", "--absolute-git-dir"]);
  if (gitDir === null) return null;
  const originUrl = git.text(cwd, ["config", "--get", "remote.origin.url"]);
  return { root: gitDir, id: repoId(identityOf({ root: gitDir, originUrl })) };
}

function pushOf(entries, context) {
  const found = { dirs: [], own: context.own };
  for (let i = 0; i < entries.length; i += 1) {
    const text = entries[i].value;
    const value = TAKES_VALUE.has(text) ? entries[(i += 1)] : undefined;
    if (!text.startsWith("-")) return verbPush(text, entries.slice(i + 1), context, found);
    if (text === "-C" && value !== undefined) found.dirs.push(value);
    found.own ||= OWN_REPOSITORY.test(text) || PUSH_SETTING.test(settingOf(text, value?.value ?? ""));
  }
  return null;
}

function placed(push, folders, speculative, where) {
  const starts = withGitDirs(folders, push.dirs, where);
  if (starts !== null) return [...starts].map((cwd) => ({ ...push, cwd }));
  return speculative ? [] : [{ ...push, own: true }];
}

function pushesIn(units, plan, where, text) {
  const tables = shippedTables();
  const pushes = [];
  for (const unit of units) {
    for (const segment of unit.call?.segments ?? []) {
      const ownsRepository = segment.vars.some((variable) => OWN_REPOSITORY_VARIABLES.has(variable.name));
      for (const command of readCommands(segment, tables)) {
        if (command.tool !== "git") continue;
        const speculative = command.speculative === true;
        const push = pushOf(wordsOf(command), { tables, text, strict: !speculative, own: !speculative && ownsRepository });
        if (push !== null) pushes.push(...placed(push, plan.get(segment) ?? null, speculative, where));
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
  const where = whereOf({ cwd: call.cwd, env: ports.env, account: ports.account });
  const pushes = pushesIn(units, planFolders(units, where), where, call.text);
  if (pushes.some((push) => push.own)) return { d: "deny", r: kit.texts.hiddenPush };
  for (const push of pushes) {
    const repo = resolveRepository({ git, cwd: push.cwd }) ?? repositoryWithoutWorkTree(git, push.cwd);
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
