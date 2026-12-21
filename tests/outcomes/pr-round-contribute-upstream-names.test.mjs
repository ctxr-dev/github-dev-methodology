import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { CLEAN, LEAK, contributionWorld } from "./lib/contribution-world.mjs";
import { PULL } from "./lib/round-world.mjs";

const STOP = "Thread T1: The text holds the name of one of your repositories. Take it out, then try again.";
const FORMER_REPO = ["github", "dev", "methodology"].join("-");
const FORMER_SLUG = `ctxr-dev/${FORMER_REPO}`;

const FORMER_ORIGINS = Object.freeze({
  "the former name of the upstream on an https address": `https://github.com/${FORMER_SLUG}.git`,
  "the former name of the upstream on a scp address": `git@github.com:${FORMER_SLUG}.git`,
});

const OTHER_REPOSITORIES = Object.freeze({
  "a fork": { origin: "https://github.com/alex/calmer.git", slug: "alex/calmer" },
  "a repository that starts with the name of the upstream": { origin: "https://github.com/ctxr-dev/calmer-tools.git", slug: "ctxr-dev/calmer-tools" },
});

const preview = (world, line) => run([String(PULL), "--replies", world.repliesFile([{ thread: "T1", kind: "fixed", line }])], world.ctx);

test("C217: a reply is checked when the origin of the repository names the upstream by its former name", async (t) => {
  for (const [name, origin] of Object.entries(FORMER_ORIGINS)) {
    const found = await preview(contributionWorld(t, { origin, slug: FORMER_SLUG }), LEAK);
    assert.equal(found.exit, 1, name);
    assert.deepEqual(found.lines, [STOP], name);
    const clean = await preview(contributionWorld(t, { origin, slug: FORMER_SLUG }), CLEAN);
    assert.equal(clean.exit, 0, `${name}: ${clean.lines.join("\n")}`);
  }
});

test("C217: a reply is not checked when the origin is another repository, whatever its name starts with", async (t) => {
  for (const [name, options] of Object.entries(OTHER_REPOSITORIES)) {
    const found = await preview(contributionWorld(t, options), LEAK);
    assert.equal(found.exit, 0, `${name}: ${found.lines.join("\n")}`);
  }
});
