import { EXIT } from "../core/output.mjs";
import { capabilityOf } from "../core/ports.mjs";
import { untrustedBlock } from "../core/secrets/mask.mjs";
import { refOf } from "../core/outcomes/round-run.mjs";
import { openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer pr read <n> [--threads] [--log]";
export const meta = { description: "read the comments, review summaries and logs of a pull request as untrusted text", surfaces: "none", needs: ["github"], usage: USAGE, canary: { args: ["--bogus"] } };

const OUTSIDER = "outsider text";
const labelled = (comment) => ({ who: comment.who, association: comment.writeAccess === true || comment.association === "owner" ? comment.association : OUTSIDER, text: comment.text });

export async function run(args, ctx) {
  const parsed = parseArgs(args, { switches: ["--threads", "--log"] });
  const pull = Number(parsed.positional[0]);
  if (parsed.problems.length > 0 || parsed.positional.length !== 1 || !Number.isInteger(pull) || pull < 1) return usageFailure(...parsed.problems, "usage: " + USAGE);
  const opened = openKit(ctx);
  if (opened.failure) return opened.failure;
  const readText = capabilityOf({ changeHost: ctx.changeHost }, "changeHost.readText");
  if (readText === undefined) return { exit: EXIT.error, lines: ["calmer: this host cannot read comment text, so there is nothing to show"], errors: [{ message: "no text reader" }] };
  const found = await readText(refOf(opened.kit, pull), { threads: parsed.options.threads === true, log: parsed.options.log === true });
  const groups = Array.isArray(found) ? found : [];
  const lines = groups.flatMap((group) => untrustedBlock(group.source, group.comments.map(labelled)).split("\n"));
  return { exit: EXIT.ok, lines: lines.length > 0 ? lines : ["nothing to read"], data: { sources: groups.map((group) => group.source) } };
}
