import { UNKNOWN_CLIENT, createExec } from "../exec.mjs";
import { firstRecordPs } from "../init/records.mjs";

const NO_PS = "the ps program was not found, and Calmer needs it to tell whether Claude, Codex or OMP started a command: install it, then run calmer doctor again";
const PS_CANNOT_ANSWER = "the ps program here cannot tell Calmer which program started which (BusyBox ps, on Alpine and in most small container images, cannot), and Calmer cannot read the process table of the kernel either, so calmer init would refuse to run: install procps, put it first on the PATH, then run calmer doctor again";

function psAnswers({ psPath, env, procRoot }) {
  const exec = createExec({ home: "", env, procRoot, read: () => JSON.stringify({ ps: psPath }) });
  return exec.clientAncestor({ start: process.pid }) !== UNKNOWN_CLIENT;
}

function psLineOf({ ps, env, procRoot }) {
  if (ps === null) return { id: "docs-readme.ps", level: "warn", message: NO_PS };
  if (!psAnswers({ psPath: ps.path, env, procRoot })) return { id: "docs-readme.ps", level: "warn", message: PS_CANNOT_ANSWER };
  return { id: "docs-readme.ps", level: "ok", message: "the ps program is there and tells Calmer which program started which" };
}

export function docsChecks({ account, env, exists, findPs = firstRecordPs, procRoot }) {
  const psLine = psLineOf({ ps: findPs({ pathValue: env.PATH ?? "" }), env, procRoot });
  const accountLine = account === null || !exists(account)
    ? { id: "docs-readme.account", level: "warn", message: "this account has no entry in the account database or no home folder, and Calmer needs both: ask whoever runs this machine to add them" }
    : { id: "docs-readme.account", level: "ok", message: "your account has an entry in the account database and a home folder" };
  return [psLine, accountLine];
}

export const doctorChecks = (ports) => docsChecks({ account: ports.account, env: ports.env, exists: ports.exists });
