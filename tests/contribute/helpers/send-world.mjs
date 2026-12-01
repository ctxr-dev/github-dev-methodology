import { removeProofTree } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadTemplates } from "../../../plugins/calmer/skills/calmer/scripts/core/contribute/body.mjs";
import { UPSTREAM_URL, readRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { startContribution } from "../../../plugins/calmer/skills/calmer/scripts/core/contribute/start.mjs";
import { loadCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/drift/copy.mjs";
import { createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { createGit } from "../../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { writeFiles } from "../../seams/lib/tmp.mjs";
import { SESSION_A, git as plainGit, makeEnv } from "../../worktrees/lib/env.mjs";
import { fakeChecks } from "./fake-checks.mjs";
import { fakeUpstream } from "./fake-port.mjs";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "../../../plugins/calmer/skills/calmer");
export const ANSWER_TEST = (expected) => `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { answer } from "../src/answer.mjs";\n\ntest("the answer", () => {\n  assert.equal(answer, ${expected});\n});\n`;
export const SOURCE = Object.freeze({ driftId: "gh@2.110.0", kind: "drift", drift: { plain: { what: "Calmer asked gh which version it is.", affects: "An old gh may not run." }, changelog: "https://github.com/cli/cli/releases" }, failing: { command: "gh --version", output: "gh version 2.110.0" } });
export const PULL_TEXT = Object.freeze({ area: "gh", summary: "accept the new version line", wrong: "The check read the gh version with a pattern that the new output no longer matches.", changed: "The pattern now accepts both forms and a test with the new output is added." });
export const ISSUE_TEXT = Object.freeze({ summary: "gh version check fails on 2.110.0", happened: "The version check printed an error.", expected: "It should read the version.", steps: "1. Install gh 2.110.0.\n2. Run the check.", command: "gh --version", output: "gh version 2.110.0\nunexpected output" });

export function sendWorld(t, { upstream: upstreamOptions = {}, blocked = null } = {}) {
  const world = makeEnv(t, { origin: "https://github.com/acme/private-app.git" });
  writeFiles(world.repo, { "package.json": '{"type":"module"}\n', "src/answer.mjs": "export const answer = 1;\n" });
  plainGit(world.repo, "add", "-A");
  plainGit(world.repo, "commit", "-q", "-m", "answer");
  plainGit(world.repo, "push", "-q", world.bare, "main");
  const exec = createExec({ home: world.home, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${world.bare}.insteadOf`, GIT_CONFIG_VALUE_0: UPSTREAM_URL } });
  const tip = plainGit(world.bare, "rev-parse", "refs/heads/main");
  const upstream = fakeUpstream({ ...upstreamOptions, policy: { baseTip: tip, ...upstreamOptions.policy } });
  const fake = fakeChecks({ blocked });
  const terminal = { answer: "y", asked: [] };
  const deps = {
    home: world.home, atomic: world.atomic, exec, git: createGit({ exec }), env: {}, accountHome: join(world.base, "account"), session: SESSION_A, masker: world.masker,
    assertSendable: async () => {}, now: () => world.clock.now, who: { home: "/Users/pat", user: "patricia" }, hide: ["private-app", "acme"],
    upstream, installed: "1.0.1", manifestPath: join(SKILL, "..", "..", ".claude-plugin", "plugin.json"), client: { id: "claude" },
    checks: fake.checks, templates: loadTemplates(join(SKILL, "assets", "contribute")), nodeTest: exec.nodeTest, removeTree: (path) => removeProofTree(world.home, path), kit: world.kit(SESSION_A),
    copy: loadCopy(join(SKILL, "assets", "contribute")), isTerminal: false, prompt: async (text) => { terminal.asked.push(text); return terminal.answer; },
  };
  const start = (key = "FIX-1") => startContribution({ deps, key, clonePath: null, source: SOURCE });
  const record = (key = "FIX-1") => readRecord({ home: world.home, id: key });
  const commitFix = (key = "FIX-1", files = { "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42) }) => {
    const worktree = record(key).worktree;
    writeFiles(worktree, files);
    plainGit(worktree, "add", "-A");
    plainGit(worktree, "commit", "-q", "-m", "fix(gh): accept the new version line");
    return worktree;
  };
  return { ...world, deps, upstream, fake, terminal, start, record, commitFix, tip };
}
