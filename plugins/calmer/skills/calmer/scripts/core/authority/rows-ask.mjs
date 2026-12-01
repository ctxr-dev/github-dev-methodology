import { rows as clientRows } from "./rows-ask-client.mjs";
import { rows as githubRows } from "./rows-ask-github.mjs";
import { rows as gitRows } from "./rows-ask-git.mjs";
import { rows as worktreeRows } from "./rows-ask-worktree.mjs";

export const rows = [...gitRows, ...clientRows, ...worktreeRows, ...githubRows];
