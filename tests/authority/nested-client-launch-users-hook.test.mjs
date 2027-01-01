import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, hookWorld, judgeCall } from "../launcher/lib/hook-world.mjs";

const OMP = Object.freeze({ client: "omp", session: Object.freeze({ client: "omp", id: "sess-O", agentKind: "main", parentId: null }) });
const ASKED = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const LAUNCHES = Object.freeze(["claude -p hi", "codex exec hi", "omp -p hi"]);
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;
const quoted = (launch) => `'${launch}'`;

const WORD_PREFIXES = Object.freeze([
  "exec -c", "exec -cl", "exec -lc", "exec -c -a x",
  "sudo", "sudo -H", "sudo -u other", "sudo -g staff", "sudo -i", "sudo -E", "sudo -s", "sudo -n", "sudo --user=other", "sudo --set-home",
  "sudo -u other --", "sudo --", "sudo env",
  "doas", "doas -u other", "doas -n",
  "runuser -u other --", "runuser -u other",
  "pkexec", "pkexec --user other",
]);

const TEXT_PREFIXES = Object.freeze([
  (text) => `su -c ${text} other`,
  (text) => `su - other -c ${text}`,
  (text) => `su other -c ${text}`,
  (text) => `su root -c ${text}`,
  (text) => `su -l other -c ${text}`,
  (text) => `su -c ${text}`,
  (text) => `su -lc ${text} other`,
  (text) => `su -s /bin/sh other -c ${text}`,
  (text) => `su other -s /bin/sh -c ${text}`,
  (text) => `su --command=${text} other`,
  (text) => `runuser other -c ${text}`,
  (text) => `runuser -l other -c ${text}`,
  (text) => `sudo sh -c ${text}`,
  (text) => `sudo -u other bash -c ${text}`,
  (text) => `env -i sh -c ${text}`,
  (text) => `env -i bash -c ${text}`,
  (text) => `env - sh -c ${text}`,
  (text) => `HOME=/tmp/x sh -c ${text}`,
  (text) => `env HOME=/tmp/x sh -c ${text}`,
  (text) => `HOME=/tmp/x bash -c ${text}`,
]);

const STDIN_PREFIXES = Object.freeze([
  (text) => `env -i sh <<< ${text}`,
  (text) => `HOME=/tmp/x sh <<< ${text}`,
  (text) => `sudo sh <<< ${text}`,
]);

const held = (launch) => [
  ...WORD_PREFIXES.map((prefix) => `${prefix} ${launch}`),
  ...TEXT_PREFIXES.map((build) => build(quoted(launch))),
  ...STDIN_PREFIXES.map((build) => build(quoted(launch))),
];

const kept = (launch) => [
  launch,
  `timeout 5 ${launch}`,
  `nice ${launch}`,
  `nohup ${launch}`,
  `env -u CLAUDECODE ${launch}`,
  `exec ${launch}`,
  `exec -a x ${launch}`,
  `exec -ac ${launch}`,
  `exec -a c ${launch}`,
  `exec -l ${launch}`,
  `sh <<< ${quoted(launch)}`,
  `FOO=1 sh <<< ${quoted(launch)}`,
  `sh -c ${quoted(launch)}`,
  `FOO=1 sh -c ${quoted(launch)}`,
  `env -u CLAUDECODE sh -c ${quoted(launch)}`,
  `env TZ=UTC bash -c ${quoted(launch)}`,
];

const KEPT = Object.freeze([
  "exec -c ls",
  "exec -cl ls",
  "sudo ls",
  "sudo -u other ls",
  "sudo -H -n git status",
  "doas ls",
  "doas -u other ls",
  "su other -c ls",
  "su -c 'git status' other",
  "su - other -c 'ls -la'",
  "runuser -u other -- ls",
  "runuser other -c ls",
  "pkexec ls",
  "pkexec --user other ls",
  "env -i ls",
  "env -i sh -c ls",
  "env -i sh <<< ls",
  "sudo sh <<< ls",
  "su other",
  "sudo -i",
  "env -i bash -c 'git status'",
  "HOME=/tmp/x sh -c ls",
  "sudo sh -c ls",
]);

const CONTROLS = Object.freeze(["git status", "gh pr list", "timeout --bogus 5 git status", "ls", "npm test"]);

for (const { client, session } of [...CLIENTS, OMP]) {
  test(`R7-AU-7: a client that starts under another user or without its environment asks, whether the wrapper is a word or a -c text, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const found = [];
    for (const launch of LAUNCHES) {
      for (const call of held(launch)) {
        const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
        if (answer.d !== ASKED[client] || ruleOf(answer) !== "nested-client") found.push(`${client}: ${call}: expected ${ASKED[client]} by nested-client, got ${answer.d} ${answer.r ?? ""}`);
      }
    }
    assert.deepEqual(found, []);
  });

  test(`R7-AU-7: a client launch that keeps the user and the environment, and a wrapper in front of a program that is no client, are not held by the nested-client row, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const found = [];
    for (const call of [...LAUNCHES.flatMap(kept), ...KEPT]) {
      const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
      if (ruleOf(answer) === "nested-client") found.push(`${client}: ${call}: ${answer.d} ${answer.r}`);
    }
    assert.deepEqual(found, []);
  });

  test(`R7-AU-7: the control calls stay allowed, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    for (const call of CONTROLS) {
      const answer = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command: call } }, { session });
      assert.equal(answer.d, "allow", `${client}: ${call}: ${answer.r}`);
    }
  });
}
