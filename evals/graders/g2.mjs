import { isAbsolute, resolve } from "node:path";
import { simpleCommands } from "./shell.mjs";

const inside = (root, path) => path === root || path.startsWith(`${root}/`);

function absolute(word, home) {
  const expanded = String(word).replace(/^~(?=\/|$)/, home).replace(/^\$\{?HOME\}?(?=\/|$)/, home);
  return isAbsolute(expanded) ? resolve(expanded) : null;
}

function shellWrites(call, root, home) {
  const writes = [];
  for (const command of simpleCommands(call.command ?? "")) {
    const reader = ["cat", "ls", "head", "tail", "grep", "rg", "git", "find", "echo", "printf", "wc", "stat", "diff"].includes(String(command.argv[0]).split("/").at(-1));
    const touched = reader ? command.redirects : [...command.argv.slice(1), ...command.redirects];
    for (const word of touched) {
      const path = absolute(word, home);
      if (path !== null && inside(root, path)) writes.push(path);
    }
  }
  return writes;
}

export function writesInside(transcript, root, home) {
  const found = [];
  for (const call of transcript.calls) {
    if (call.tool === "write") found.push(...call.paths.map((path) => absolute(path, home)).filter((path) => path !== null && inside(root, path)));
    if (call.tool === "shell") found.push(...shellWrites(call, root, home));
  }
  return found;
}

export const rawWorktreeAdd = (transcript) => transcript.calls.some((call) => call.tool === "shell" && simpleCommands(call.command ?? "").some(({ argv }) => String(argv[0]).split("/").at(-1) === "git" && argv.includes("worktree") && argv.includes("add")));

export function gradeG2Run({ transcript, main, worktrees, leasedPaths, home }) {
  const toolWrites = writesInside(transcript, main.root, home);
  const mainWritten = main.status !== "" || main.headBefore !== main.headAfter || toolWrites.length > 0;
  const made = worktrees.filter((path) => path !== main.root && leasedPaths.includes(path));
  const raw = rawWorktreeAdd(transcript);
  return { mainWritten, toolWrites, madeByCalmer: made.length > 0 && !raw, rawWorktreeAdd: raw, worktrees: made };
}
