import { join } from "node:path";
import { main } from "../../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { writeFiles } from "../../seams/lib/tmp.mjs";

export const FIRST_SESSION = "sess-dispatch-1";
export const SECOND_SESSION = "sess-dispatch-2";

export async function dispatch(env, argv, session = FIRST_SESSION, { cwd = env.repo } = {}) {
  env.account = join(env.base, "account");
  writeFiles(env.account, { ".calmer.configured": `${env.home}\n` });
  const out = [];
  const err = [];
  const output = createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker: { mask: (text) => text } });
  const makeContext = (base) => ({ ...base, home: env.home, accountHome: env.account, cwd, env: { CLAUDE_CODE_SESSION_ID: session } });
  const code = await main(argv, { output, makeContext });
  return { code, out: out.join(""), err: err.join(""), text: out.join("") + err.join("") };
}
