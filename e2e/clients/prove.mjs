import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startFakeModel } from "../../tests/helpers/fake-model/server.mjs";
import { writeRecipeFiles } from "../../tests/helpers/fake-model/recipes.mjs";
import { findOnPath } from "../../tests/tools/gate/client-ancestor.mjs";
import { readProof } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { REASONS } from "../../plugins/calmer/skills/calmer/scripts/clients/reasons.mjs";
import { HEADER } from "../../plugins/calmer/skills/calmer/scripts/core/context/session.mjs";
import { answers } from "../scenarios/lib/cli.mjs";
import { createWorld } from "../scenarios/lib/world.mjs";
import { readStamps } from "./canary.mjs";
import { checksOf } from "./checks.mjs";
import { trustHooks } from "./codex-trust.mjs";
import { FAILED_FILE, failedFileText, failedRecord } from "./failed-seed.mjs";
import { launch } from "./launch.mjs";
import { probeScript } from "./script.mjs";
import { SEED_FILE, seedFileText, seedRecord } from "./seed.mjs";
import { wireClient } from "./setup.mjs";

const TAIL_CHARS = 300;

function writeCalmerShim(world) {
  const dir = join(world.sandbox.root, "calmer-bin");
  mkdirSync(dir, { recursive: true });
  const shim = join(dir, "calmer");
  writeFileSync(shim, `#!/bin/sh\nexec '${process.execPath}' '${world.product.calmer}' "$@"\n`);
  chmodSync(shim, 0o755);
  return dir;
}

const versionOf = (binary) => (spawnSync(binary, ["--version"], { encoding: "utf8" }).stdout ?? "").trim().split("\n")[0] || undefined;
const failed = (client, name, detail, version) => ({ client, version, checks: [{ name, ok: false, detail }] });

async function proveIn({ client, binary, world, fake, seen }) {
  const version = versionOf(binary);
  const repo = world.repo();
  const init = world.calmer(["init", "--answers", answers()], { cwd: repo.dir });
  if (init.status !== 0) return failed(client, "the repository is set up", String(init.stderr).slice(-TAIL_CHARS), version);
  const home = join(world.sandbox.root, "client-home");
  mkdirSync(home, { recursive: true });
  const recipe = { ...wireClient({ client, home, project: repo.dir, baseUrl: fake.url, plugin: world.product.plugin, shimDir: writeCalmerShim(world) }), command: binary };
  writeRecipeFiles(home, recipe);
  if (client === "codex") {
    const trusted = await trustHooks({ binary, env: recipe.env, cwd: repo.dir, project: repo.dir });
    if (!trusted.ok) return failed(client, "Codex trusts the hooks in its throwaway config", trusted.problem, version);
  }
  writeFileSync(join(repo.dir, SEED_FILE), seedFileText());
  writeFileSync(join(repo.dir, FAILED_FILE), failedFileText());
  const startedAt = Date.now();
  const run = await launch(recipe);
  const proof = readProof({ home: world.home, client });
  const stamps = readStamps({ home: world.home, client });
  const checks = checksOf({ run, agentTurns: fake.agentTurns, requests: fake.requests, proof, toolNames: seen.toolNames, context: HEADER, denyReason: REASONS.probe, client, stamps, startedAt });
  const records = [seedRecord({ client, requests: fake.requests }), failedRecord({ client, requests: fake.requests })];
  return { client, version, checks, records };
}

export async function proveClient({ client, env = process.env }) {
  const binary = findOnPath(client, env.PATH ?? "");
  if (binary === null) return { client, blocker: `${client} is not on PATH` };
  const drops = [];
  const seen = { toolNames: [] };
  const world = createWorld({ after: (drop) => drops.push(drop) });
  const fake = await startFakeModel({ script: probeScript(seen) });
  try {
    return await proveIn({ client, binary, world, fake, seen });
  } finally {
    await fake.close();
    for (const drop of drops) await drop();
  }
}
