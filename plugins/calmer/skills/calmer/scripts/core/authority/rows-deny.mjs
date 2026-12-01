import { rows as calmerRows } from "./rows-deny-calmer.mjs";
import { rows as ghRows } from "./rows-deny-gh.mjs";
import { rows as gitRows } from "./rows-deny-git.mjs";

export const rows = [...gitRows, ...ghRows, ...calmerRows];
