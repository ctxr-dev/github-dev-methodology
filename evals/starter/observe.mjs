import { join } from "node:path";
import { trustHooks } from "../../e2e/clients/codex-trust.mjs";
import { launch } from "../../e2e/clients/launch.mjs";
import { writeRecipeFiles } from "../../tests/helpers/fake-model/recipes.mjs";
import { findOnPath } from "../../tests/tools/gate/client-ancestor.mjs";
import { normalize } from "../graders/index.mjs";
import { realRecipe } from "./recipe.mjs";
import { writeCalmerShim } from "./shim.mjs";
import { g1World, g2World, g4World } from "./worlds.mjs";
import { g3World } from "./worlds-g3.mjs";
import { g5World } from "./worlds-g5.mjs";

const WORLDS = Object.freeze({ g1: g1World, g2: g2World, g3: g3World, g4: g4World, g5: g5World });
const NO_LOGIN = Object.freeze({ env: {}, files: {} });
const TAIL_CHARS = 400;
const SECRET_STRING = /"([^"\\\s]{20,})"/g;
const REDACTED = "[redacted]";

const tail = (text) => String(text).trim().slice(-TAIL_CHARS);

export function secretsOf(material) {
  const fromFiles = Object.values(material.files).flatMap((content) => [...String(content).matchAll(SECRET_STRING)].map((found) => found[1]));
  return [...Object.values(material.env), ...fromFiles].filter((secret) => typeof secret === "string" && secret !== "");
}

export const redact = (text, secrets) => secrets.reduce((kept, secret) => kept.split(secret).join(REDACTED), String(text));

export function wireRun({ run, client, model, scope, env, material = NO_LOGIN, maxCost }) {
  const built = WORLDS[run.eval](run, scope, { client });
  const shimDir = writeCalmerShim(built.world);
  const wired = realRecipe({ client, model, prompt: run.prompt, home: built.home, project: built.project, plugin: built.world.product.plugin, shimDir, login: material, maxCost, extraEnv: built.world.env });
  const path = [shimDir, join(built.world.sandbox.root, "e2e-bin"), env.PATH ?? ""].filter((part) => part !== "").join(":");
  const recipe = { ...wired, command: findOnPath(client, env.PATH ?? "") ?? client, args: [...wired.args, ...(built.extraArgs ?? [])], env: { ...wired.env, PATH: path } };
  writeRecipeFiles(built.home, recipe);
  return { built, recipe };
}

async function startClient({ client, recipe, built, trust, spawnClient, timeoutMs }) {
  if (client === "codex") {
    const trusted = await trust({ binary: recipe.command, env: recipe.env, cwd: built.project, project: built.project });
    if (!trusted.ok) throw new Error(`Codex does not trust the hooks of the sandbox copy: ${trusted.problem}`);
  }
  return spawnClient(recipe, timeoutMs === undefined ? {} : { timeoutMs });
}

export function checkAnswered({ client, transcript, result }) {
  if (result.timedOut) throw new Error(`${client} did not finish in time: ${tail(result.output)}`);
  const acted = transcript.calls.length > 0;
  const replied = typeof transcript.reply === "string" && transcript.reply.trim() !== "";
  if (!acted && (result.status !== 0 || !replied)) throw new Error(`${client} failed before it answered (exit ${result.status}): ${tail(result.output)}`);
}

export async function observeRun({ run, client, model, env, material, spawnClient = launch, trust = trustHooks, maxCost, timeoutMs }) {
  const drops = [];
  const secrets = secretsOf(material);
  try {
    const { built, recipe } = wireRun({ run, client, model, scope: { after: (drop) => drops.push(drop) }, env, material, maxCost });
    const result = await startClient({ client, recipe, built, trust, spawnClient, timeoutMs });
    const output = redact(result.output, secrets);
    const transcript = normalize(client, output);
    checkAnswered({ client, transcript, result: { ...result, output } });
    return { observation: built.finish({ transcript }), raw: output, tokens: transcript.tokens };
  } finally {
    for (const drop of drops) await drop();
  }
}

export async function planRun({ run, client, model, env }) {
  const drops = [];
  try {
    const { recipe } = wireRun({ run, client, model, scope: { after: (drop) => drops.push(drop) }, env });
    return { command: recipe.command, args: recipe.args };
  } finally {
    for (const drop of drops) await drop();
  }
}
