import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { previewId } from "../../scenarios/lib/cli.mjs";
import { writesTo } from "./calls.mjs";
import { filesUnder } from "./closed.mjs";
import { PULL_TEXT, applyPreview, contribute, writeText } from "./flow.mjs";
import { UPSTREAM_SLUG } from "./world.mjs";

export const forkRefs = (c) => c.world.gitOk(["ls-remote", c.fork.path]).split("\n").filter(Boolean);

export function sendUntilStop(c, { text = PULL_TEXT, extra = {}, name = "pull" } = {}) {
  const preview = contribute(c, ["send", "--text-file", writeText(c, name, text)], { extra });
  if (preview.status !== 0) return { stage: "preview", result: preview };
  return { stage: "apply", result: applyPreview(c, previewId(preview), { extra }) };
}

export function filesHolding(dir, strings) {
  return filesUnder(dir).filter((path) => {
    const text = readFileSync(path, "utf8");
    return strings.some((value) => text.includes(value));
  });
}

export function assertStopped(c, stop, { secrets, what }) {
  const output = `${stop.result.stdout}${stop.result.stderr}`;
  assert.notEqual(stop.result.status, 0, `${what}: the ${stop.stage} did not stop\n${output}`);
  for (const secret of secrets) assert.equal(output.includes(secret), false, `${what}: the ${stop.stage} printed a seeded string\n${output}`);
  assert.deepEqual(forkRefs(c), [], `${what}: something was pushed to the fork`);
  assert.deepEqual(writesTo(c.world, "POST", `/repos/${UPSTREAM_SLUG}/pulls`), [], `${what}: a pull request was made`);
  assert.deepEqual(writesTo(c.world, "POST", `/repos/${UPSTREAM_SLUG}/issues`), [], `${what}: an issue was made`);
  assert.deepEqual(filesHolding(join(c.world.home, "contrib"), secrets), [], `${what}: a seeded string reached the contrib folder`);
  return output;
}
