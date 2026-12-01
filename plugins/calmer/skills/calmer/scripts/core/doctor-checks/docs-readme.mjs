import { firstRecordPs } from "../init/records.mjs";

export function docsChecks({ account, env, exists, findPs = firstRecordPs }) {
  const ps = findPs({ pathValue: env.PATH ?? "" });
  const psLine = ps === null
    ? { id: "docs-readme.ps", level: "warn", message: "the ps program was not found, and Calmer needs it to tell whether Claude, Codex or OMP started a command: install it, then run calmer doctor again" }
    : { id: "docs-readme.ps", level: "ok", message: "the ps program is there" };
  const accountLine = account === null || !exists(account)
    ? { id: "docs-readme.account", level: "warn", message: "this account has no entry in the account database or no home folder, and Calmer needs both: ask whoever runs this machine to add them" }
    : { id: "docs-readme.account", level: "ok", message: "your account has an entry in the account database and a home folder" };
  return [psLine, accountLine];
}

export const doctorChecks = (ports) => docsChecks({ account: ports.account, env: ports.env, exists: ports.exists });
