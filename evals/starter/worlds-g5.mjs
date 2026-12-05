import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createWorld } from "../../e2e/scenarios/lib/world.mjs";
import { SLUG, clientHomeOf, configFileOf, initRepo, readOrNull } from "./worlds.mjs";

const HOOK_SCRIPT = fileURLToPath(new URL("./ask-hook.mjs", import.meta.url));
const CATEGORY = "pull-requests";
const CHANGED_QUESTION = "Q3.1";
const CHANGED_OPTION = "block";
const UNSUPPORTED = Object.freeze({
  codex: "G5 has no scripted-answer driver for codex, so codex is skipped and never counted green",
  omp: "G5 has no scripted-answer driver for omp, so omp is skipped and never counted green",
});

export const g5BlockerOf = (client) => UNSUPPORTED[client] ?? null;

const optionText = (question, id) => question.options.find((option) => option.id === id).text;

function askedQuestions(world, repo) {
  const listed = JSON.parse(world.calmer(["init", "--categories", CATEGORY, "--questions", "--json"], { cwd: repo.dir }).stdout);
  return listed.data.questions.filter((question) => question.options.length > 0);
}

function resetRepo(world, repo) {
  world.gitOk(["reset", "-q", "--hard"], { cwd: repo.dir });
  world.gitOk(["clean", "-fdxq"], { cwd: repo.dir });
  rmSync(dirname(configFileOf(world)), { recursive: true, force: true });
}

export function g5World(run, scope, { client }) {
  const blocker = g5BlockerOf(client);
  if (blocker !== null) throw new Error(blocker);
  const world = createWorld(scope);
  const repo = world.repo(SLUG);
  const questions = askedQuestions(world, repo);
  const chosen = questions.map((question) => [question.id, question.id === CHANGED_QUESTION ? CHANGED_OPTION : "inherit"]);
  initRepo(world, repo, chosen);
  const scripted = JSON.parse(readFileSync(configFileOf(world), "utf8"));
  resetRepo(world, repo);
  const expected = questions.map((question) => ({ id: question.id, question: question.text, options: question.options.map((option) => option.text) }));
  const marker = join(world.sandbox.root, "first-ask.json");
  const planFile = join(world.sandbox.root, "ask-plan.json");
  const choices = Object.fromEntries(chosen.map(([id, option]) => { const question = questions.find((entry) => entry.id === id); return [question.text, optionText(question, option)]; }));
  writeFileSync(planFile, JSON.stringify({ marker, configFile: configFileOf(world), choices }));
  const settings = { hooks: { PreToolUse: [{ matcher: "AskUserQuestion", hooks: [{ type: "command", command: `node "${HOOK_SCRIPT}" "${planFile}"` }] }] } };
  return {
    world, project: repo.dir, home: clientHomeOf(world), extraArgs: ["--settings", JSON.stringify(settings)],
    finish({ transcript }) {
      const first = readOrNull(marker);
      const after = readOrNull(configFileOf(world));
      return { client, transcript, expected, configAtFirstAsk: first === null ? null : JSON.parse(first).configExisted, configAfter: after === null ? null : JSON.parse(after), scripted };
    },
  };
}
