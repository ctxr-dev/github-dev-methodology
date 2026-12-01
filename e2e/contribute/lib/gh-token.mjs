import { chmodSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FRONT = fileURLToPath(new URL("../../scenarios/lib/gh-front.mjs", import.meta.url));
const NO_LOGIN = "You are not logged into any GitHub hosts. To log in, run: gh auth login";

export const TOKENS = Object.freeze({
  classic: "ghp_E2eSeededClassicToken0123456789abcdefABCDEF",
  fine: "github_pat_11E2ESEED0_seededFineGrainedToken0123456789abcdefghijklmnopqrstuv",
  none: null,
});

const quoted = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;

const tokenAnswer = (token) => (token === null ? `echo ${quoted(NO_LOGIN)} >&2\n    exit 1` : `printf '%s\\n' ${quoted(token)}\n    exit 0`);

function wrapperScript(token) {
  return ["#!/bin/sh", 'case "$*" in', "  'auth token')", `    ${tokenAnswer(token)}`, "    ;;", "esac", `exec ${quoted(process.execPath)} ${quoted(FRONT)} "$@"`, ""].join("\n");
}

export function installContribGh(world, { token = TOKENS.classic } = {}) {
  writeFileSync(world.tools.gh, wrapperScript(token));
  chmodSync(world.tools.gh, 0o755);
  return { token };
}
