import assert from "node:assert/strict";
import { test } from "node:test";
import { shippedGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-shipped.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask-client.mjs";
import { assertAskFrame, assertHits, assertMisses, hitBy, judge } from "./rows-judge.mjs";

const MARKER_REPO = { calmerRepo: true };

test("client-lifecycle: removing, disabling and the install side of every client always ask", () => {
  assertHits(rows, "client-lifecycle", "ask", [
    "claude plugin disable calmer",
    "claude plugin uninstall calmer",
    "claude plugin marketplace remove calmer",
    "claude plugin install calmer@x",
    "claude plugin add calmer@x",
    "claude plugin update calmer",
    "claude plugin marketplace add ctxr-dev/x",
    "claude plugin marketplace update x",
    "omp plugin uninstall calmer",
    "omp plugin disable calmer",
    "omp plugin install calmer@x",
    "omp plugin upgrade calmer",
    "omp plugin marketplace add ctxr-dev/x",
    "omp plugin marketplace update x",
    "codex plugin remove calmer",
    "codex plugin add calmer@x",
    "codex plugin marketplace add ctxr-dev/x",
    "codex plugin marketplace upgrade",
    "gh extension install owner/gh-x",
    "gh extension upgrade --all",
    "/usr/local/bin/claude plugin uninstall calmer",
    "claude --debug plugin uninstall calmer",
    "sudo omp plugin uninstall calmer",
    "sh -c 'codex plugin remove calmer'",
  ]);
});

test("client-lifecycle: reads, other clients' verbs and similar names pass", () => {
  assertMisses(rows, "client-lifecycle", [
    "claude plugin list",
    "claude plugin validate .",
    "omp plugin list",
    "codex plugin list",
    "codex plugin uninstall calmer",
    "gh extension list",
    "gh extension exec x",
    "claude -p 'plugin uninstall'",
    "echo claude plugin uninstall calmer",
    "claudex plugin uninstall calmer",
    "git plugin install x",
  ]);
});

test("client-lifecycle: the dev script literals match only in a repository that holds the marker", () => {
  const literals = ["npm run dev:omp", "npm run dev:omp -- --remove", "npm exec -- npm run dev:omp", "npm run --silent dev:omp"];
  assertHits(rows, "client-lifecycle", "ask", literals, MARKER_REPO);
  assertMisses(rows, "client-lifecycle", literals);
  assertMisses(rows, "client-lifecycle", literals, { calmerRepo: false });
  assertMisses(rows, "client-lifecycle", ["npm run dev:calmer", "npm run dev:bootstrap", "npm run dev:omp-x", "npm run test", "pnpm run dev:omp"], MARKER_REPO);
});

test("nested-client: a client started with its hooks off, moved or auto-answering asks", () => {
  assertHits(rows, "nested-client", "ask", [
    "HOME=/tmp/h claude -p x",
    "env XDG_CONFIG_HOME=/tmp/c codex exec x",
    "CLAUDE_CODE_SIMPLE=1 claude -p x",
    "CLAUDE_CONFIG_DIR=/tmp/c claude -p x",
    "codex --ignore-user-config exec x",
    "omp --no-extensions -p x",
    "claude --dangerously-skip-permissions -p x",
    "claude --permission-mode bypassPermissions -p x",
    "claude --permission-mode=acceptEdits -p x",
    "claude --bare -p x",
    "claude --settings /x/s.json -p x",
    "claude --setting-sources project -p x",
    "codex --yolo exec x",
    "codex --dangerously-bypass-hook-trust exec x",
    "codex --dangerously-bypass-approvals-and-sandbox exec x",
    "codex -a never exec x",
    "codex --ask-for-approval never exec x",
    "codex -c features.hooks=false exec x",
    "codex --config approval_policy=never exec x",
    "codex --disable hooks exec x",
    "codex --profile x exec y",
    "CODEX_HOME=/x codex exec y",
    "omp --yolo -p x",
    "omp --auto-approve -p x",
    "omp --approval-mode yolo -p x",
    "PI_CODING_AGENT_DIR=/x omp -p x",
    "PI_CONFIG_DIR=/x omp -p x",
    "OMP_PROFILE=x omp -p x",
    "HOME=/x env codex exec y",
    "timeout 60 claude --bare -p x",
    "bash -c 'HOME=/tmp/h claude -p x'",
    "CALMER_GUARD=off claude -p x",
    "CALMER_HOME=/tmp/h omp -p x",
    "codex -c hooks=[] exec x",
    "codex --config hooks=[] exec x",
    "codex -chooks=[] exec x",
    "codex -c features.plugins=false exec x",
    "codex --disable codex_hooks exec x",
    "codex -p other exec x",
    "omp -e ./x.js -p x",
    "omp --extension=./x.js -p x",
    "omp --hook ./x.js -p x",
    "omp --trusted-extension /x.js -p x",
    "env -i claude -p x",
    "env --ignore-environment codex exec x",
    "env - omp -p x",
    "env -iv claude -p x",
  ]);
});

test("nested-client: a client with no switch and other programs pass", () => {
  assertMisses(rows, "nested-client", [
    "claude -p x",
    "codex exec x",
    "omp -p x",
    "claude --permission-mode default -p x",
    "codex -c model=x exec y",
    "codex -a on-request exec y",
    "TZ=UTC claude -p x",
    "echo claude --bare",
    "claudex --bare -p x",
    "HOME=/tmp/h ls",
    "ls",
    "codex -cmodel=x exec y",
    "env -u CLAUDECODE claude -p x",
    "env -C /tmp omp -p x",
    "env -i ls",
  ]);
});

test("nested-client: the words are the data of hook-switches.json, so every recorded switch asks", () => {
  const { clients } = shippedGuardData().hookSwitches;
  let checked = 0;
  for (const [client, spec] of Object.entries(clients)) {
    const binary = spec.binaries[0];
    for (const flag of spec.flags) {
      const value = flag.values?.[0] ?? (flag.valuePattern === undefined ? null : { "hooks|plugins": "features.hooks=false", "^approval_policy\\s*=\\s*never$": "approval_policy=never" }[flag.valuePattern]);
      const text = value === null ? `${binary} ${flag.flag} x` : `${binary} ${flag.flag} ${value} x`;
      assert.ok(hitBy(rows, "nested-client", text) !== null, `${client}: ${text}`);
      checked += 1;
    }
    for (const env of spec.env) {
      assert.ok(hitBy(rows, "nested-client", `${env.name}=/tmp/x ${binary} -p x`) !== null, `${client}: ${env.name}`);
      checked += 1;
    }
  }
  const recorded = Object.values(clients).reduce((total, spec) => total + spec.flags.length + spec.env.length, 0);
  assert.equal(checked, recorded);
  assert.ok(recorded >= 39, `only ${recorded} switches are recorded`);
});

test("launch-environment: launchctl setenv, unsetenv and config ask wherever the call stands", () => {
  assertHits(rows, "launch-environment", "ask", [
    "launchctl setenv HUSKY 0",
    "launchctl unsetenv HUSKY",
    "launchctl config user path /tmp/x",
    "/bin/launchctl setenv X 1",
    "/bin/launchctl asuser 501 launchctl setenv X 1",
    "sudo launchctl setenv X 1",
    "sh -c 'launchctl setenv HUSKY 0'",
  ]);
  assertMisses(rows, "launch-environment", ["launchctl print system", "launchctl list", "launchctl getenv HUSKY", "launchctl asuser 501 /bin/ls", "echo launchctl setenv X 1", "launchctl"]);
});

test("the ask reasons are the rule id and the slot sentence, hold nothing of the call and fit the cap", () => {
  const marker = "markerbranch7f3a";
  const calls = [
    ["client-lifecycle", `claude plugin uninstall ${marker}`],
    ["nested-client", `HOME=/tmp/${marker} claude -p x`],
    ["launch-environment", `launchctl setenv ${marker} 1`],
  ];
  for (const [rule, text] of calls) assertAskFrame(hitBy(rows, rule, text), [marker, text]);
  assert.equal(hitBy(rows, "launch-environment", "launchctl setenv X 1").reason, "launch-environment: this command sets or removes a variable that every program started later will see, and a variable can switch Calmer's guards off. Answer yes only if you mean to do it.");
});

test("no row of this module ever denies or allows, and every row id is unique", () => {
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  for (const text of ["claude plugin uninstall x", "HOME=/x claude -p y", "launchctl setenv A 1", "CALMER_GUARD=off claude -p x"]) {
    const hits = judge(rows, text);
    assert.ok(hits.length > 0, text);
    for (const hit of hits) assert.equal(hit.decision, "ask", text);
  }
});
