import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { OWN_REPO, SECRET_REPO, UPSTREAM, upstreamWorld } from "./lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const SAY = `see ${SECRET_REPO}`;
const stopped = (answer) => answer.d === "deny" && answer.r.includes(STOP);
const CLIENTS = ["claude", "codex"];

const bash = (world, client, command) => runHook({ client, event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command }, cwd: world.cwd }, env: {}, ports: world.ports({ cwd: world.cwd }) });

const GH_PROGRAMS = ["gh", "GH", "/usr/bin/GH", "/opt/homebrew/bin/gh", "./Gh"];
const CURL_PROGRAMS = ["curl", "CURL", "/usr/bin/Curl"];
const WGET_PROGRAMS = ["wget", "WGET", "/usr/bin/wget"];

const ghForm = (program, repo) => `${program} issue comment 7 -R ${repo} --body-file=- <<EOF\n${SAY}\nEOF`;
const curlForm = (program, repo) => `${program} -X POST https://api.github.com/repos/${repo}/issues/7/comments -d @- <<'EOF'\n{"body":"${SAY}"}\nEOF`;
const wgetForm = (program, repo) => `${program} --post-file=- https://api.github.com/repos/${repo}/issues/7/comments <<'EOF'\n${SAY}\nEOF`;

const pairsOf = (repo) => [
  ...GH_PROGRAMS.map((program) => ({ typed: ghForm(program, repo), plain: ghForm("gh", repo) })),
  ...CURL_PROGRAMS.map((program) => ({ typed: curlForm(program, repo), plain: curlForm("curl", repo) })),
  ...WGET_PROGRAMS.map((program) => ({ typed: wgetForm(program, repo), plain: wgetForm("wget", repo) })),
];
const formsOf = (repo) => pairsOf(repo).map((pair) => pair.typed);

test("R2-SE-1: a heredoc on a send written with a program path or another case is read for the upstream on claude", async (t) => {
  const world = await upstreamWorld(t);
  const missed = [];
  for (const command of formsOf(UPSTREAM)) if (!stopped(await bash(world, "claude", command))) missed.push(command.split("\n")[0]);
  assert.deepEqual(missed, []);
});

test("R2-SE-1: a heredoc on a send gets the same answer however the program is written, on both clients", async (t) => {
  const world = await upstreamWorld(t);
  const differing = [];
  for (const client of CLIENTS) {
    for (const repo of [UPSTREAM, OWN_REPO]) {
      for (const { typed, plain } of pairsOf(repo)) {
        const [got, reference] = [await bash(world, client, typed), await bash(world, client, plain)];
        if (got.d !== reference.d || got.r !== reference.r) differing.push(`${client} ${typed.split("\n")[0]}`);
      }
    }
  }
  assert.deepEqual(differing, []);
});

test("R2-SE-1: the same heredoc forms aimed at an own repository are not stopped", async (t) => {
  const world = await upstreamWorld(t);
  for (const client of CLIENTS) {
    for (const command of formsOf(OWN_REPO)) assert.equal(stopped(await bash(world, client, command)), false, `${client} ${command.split("\n")[0]}`);
  }
});
