import { resolve } from "node:path";
import { splitCommand } from "../../core/secrets/outbound.mjs";
import { checkPush } from "../../core/secrets/pushscan.mjs";
import { createGit } from "../../core/worktrees/git.mjs";
import { resolveRepository } from "../../core/worktrees/repository.mjs";

const TAKES_VALUE = new Set(["-C", "-c"]);

function verbOf(words) {
  for (let i = 1; i < words.length; i += 1) {
    if (TAKES_VALUE.has(words[i])) i += 1;
    else if (!words[i].startsWith("-")) return words[i];
  }
  return null;
}

function aimed(words, cwd) {
  const rest = [words[0]];
  let folder = cwd;
  for (let i = 1; i < words.length; i += 1) {
    if (words[i] === "-C" && i + 1 < words.length) {
      folder = resolve(folder, words[i + 1]);
      i += 1;
    } else rest.push(words[i]);
  }
  return { words: rest, cwd: folder };
}

export async function judgePush({ call, kit, ports }) {
  if (call.kind !== "shell" || typeof call.text !== "string" || typeof call.cwd !== "string") return null;
  const pushes = splitCommand(call.text).filter((words) => words[0] === "git" && verbOf(words) === "push");
  const git = createGit({ exec: ports.exec });
  for (const push of pushes.map((words) => aimed(words, call.cwd))) {
    const repo = resolveRepository({ git, cwd: push.cwd });
    if (repo === null) continue;
    const result = await checkPush({
      exec: ports.exec, cwd: push.cwd, words: push.words, texts: kit.texts, masker: kit.masker, home: kit.home, atomic: kit.atomic,
      root: repo.root, repo: repo.id, clock: kit.now, deadlineMs: kit.deadlineMs, startedAt: kit.startedAt,
    });
    if (result.decision === "deny") return { d: "deny", r: result.reason };
  }
  return null;
}
