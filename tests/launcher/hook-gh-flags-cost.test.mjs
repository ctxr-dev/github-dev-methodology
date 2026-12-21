import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { createUpstreamGuard } from "../../plugins/calmer/skills/calmer/scripts/clients/secrets/upstream-guard.mjs";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { scanStepsSpent } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan-budget.mjs";
import { splitCommand } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
import { spawnedAnswer, spawnedWorld } from "../authority/lib/spawned-hook.mjs";
import { allLocks, hookWorld, judgeCall } from "./lib/hook-world.mjs";
import { contextualMasker } from "./lib/secret-env.mjs";

const TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const CLIENT_NAMES = ["claude", "codex", "omp"];
const FLAG = "-f a=b ";
const LARGE = SHELL_TEXT_LIMIT - 256;
const PARENS = 6000;
const LATER_PIECES = 20;

const decided = (answer) => answer.d === "ask" || answer.d === "deny";
const ghWithFlags = (size) => `gh api ${FLAG.repeat(Math.floor((size - 8) / FLAG.length))}x`;
const shown = (answer) => JSON.stringify(answer).slice(0, 160);

test("D1199: the upstream guard reads the text of a call once however many pieces of it are checked", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const guard = createUpstreamGuard({ kit: { exec: world.env.exec, home: world.env.home, env: {} }, ports: {}, cwd: world.worktree });
  const call = { kind: "bash", command: `gh api -f a=b; echo ${"(".repeat(PARENS)}` };
  const spent = async (pieces) => {
    const before = scanStepsSpent();
    for (let piece = 0; piece < pieces; piece += 1) await guard.extraCheck({ text: "b", words: ["gh", "api", "-f", "a=b"], env: {}, call });
    return scanStepsSpent() - before;
  };
  const first = await spent(1);
  const later = await spent(LATER_PIECES);
  assert.ok(first > 100_000, `${first} steps to read ${call.command.length} characters`);
  assert.ok(later < first, `${later} steps for ${LATER_PIECES} more pieces, ${first} steps for the first`);
});

test("D1199: the upstream guard reads the text of a call once for its inline repositories and for its heredoc check", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const guard = createUpstreamGuard({ kit: { exec: world.env.exec, home: world.env.home, env: {} }, ports: {}, cwd: world.worktree });
  const text = `gh api -f a=b; echo ${"(".repeat(PARENS)}`;
  const spent = async (work) => {
    const before = scanStepsSpent();
    await work();
    return scanStepsSpent() - before;
  };
  const splitting = await spent(async () => splitCommand(text));
  const lexing = await spent(async () => lex(text));
  await guard.extraCheck({ text: "b", words: ["gh", "api", "-f", "a=b"], env: {}, call: { kind: "bash", command: text } });
  const heredoc = await spent(() => guard.heredocCheck({ class: "bash", text }));
  assert.ok(splitting > 100_000, `${splitting} steps to split ${text.length} characters`);
  assert.ok(heredoc < lexing + splitting / 2, `${heredoc} steps for the heredoc check after the first check, ${lexing} to lex the text and ${splitting} to split it`);
});

test("D1199: the upstream guard strips the text flags of a send once however many pieces of it are checked", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const guard = createUpstreamGuard({ kit: { exec: world.env.exec, home: world.env.home, env: {} }, ports: {}, cwd: world.worktree });
  const words = ["gh", "api", ...Array.from({ length: 400 }, () => ["-f", "a=b"]).flat()];
  let reads = 0;
  const counted = new Proxy(words, { get: (target, key, receiver) => ((typeof key === "string" && /^\d+$/.test(key) && (reads += 1)), Reflect.get(target, key, receiver)) });
  const call = { kind: "bash", command: "gh api -f a=b" };
  const check = () => guard.extraCheck({ text: "b", words: counted, env: {}, call });
  await check();
  const first = reads;
  for (let piece = 1; piece < LATER_PIECES; piece += 1) await check();
  assert.ok(first >= words.length, `${first} reads of ${words.length} words for the first piece`);
  assert.ok(reads < 2 * first, `${reads} reads for ${LATER_PIECES} pieces, ${first} reads for the first`);
});

test("D1199: a gh call with many flags is refused on every client", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const offenders = [];
  for (const client of CLIENT_NAMES) {
    const command = ghWithFlags(4096);
    const answer = await judgeCall(world, client, { tool: TOOL[client], input: { command }, extra: { permission_mode: MODE[client] } }, { ports: { masker: contextualMasker } });
    if (!decided(answer)) offenders.push(`${client}: ${command.length} chars -> ${shown(answer)}`);
  }
  assert.deepEqual(offenders, []);
});

test("D1199: the hook process answers a gh call of the text limit before its hang guard, with a decision", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const spawned = spawnedWorld(t, world);
  const offenders = [];
  for (const client of CLIENT_NAMES) {
    const command = ghWithFlags(LARGE);
    const answer = spawnedAnswer(spawned, client, command);
    if (!decided(answer)) offenders.push(`${client}: ${command.length} chars -> ${shown(answer)}`);
  }
  assert.deepEqual(offenders, []);
});
