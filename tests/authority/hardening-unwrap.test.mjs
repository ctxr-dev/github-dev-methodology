import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL_CLIENTS, AT_DECIDE, CLIENTS, SOLO, askReason, judge, mismatches, mismatchesPerAuthority, rowMismatches, rulesOf, textDeny, withPermissions } from "./lib/hardening-kit.mjs";

const NEVER = { ...SOLO, permissions: withPermissions("never") };
const ASK = { ...SOLO, permissions: withPermissions("ask") };
const CLAUDE = CLIENTS[0];
const COMMIT_ADVICE = "write the message with -m in single quotes or with -F <file>";
const OWN_CALL = "run this as its own call";

const PUSH = "git push origin feature";
const GROUPED_PUSH = [`${PUSH}; ls`, `${PUSH} && ls`, `ls || ${PUSH}`, `ls | ${PUSH}`, `${PUSH} &`, `${PUSH}\nls`, "git push origin \\\nfeature", `if true; then ${PUSH}; fi`, `( ${PUSH} )`, `{ ${PUSH}; }`, `for i in 1; do ${PUSH}; done`, `$(${PUSH})`, `\`${PUSH}\``];
const GROUPED_SEND = GROUPED_PUSH.map((call) => call.replace(PUSH, "gh issue comment 5 -b hi"));
const GROUPED_LOCK = GROUPED_PUSH.map((call) => call.replace(PUSH, "gh pr merge 5"));
const GROUPED_CALMER = GROUPED_PUSH.map((call) => call.replace(PUSH, "calmer cleanup --apply x"));

test(`C103: one simple command, by form: a push, a send, a lock and a Calmer lock command in a group are denied under every authority value (${AT_DECIDE})`, async () => {
  for (const calls of [GROUPED_PUSH, GROUPED_SEND, GROUPED_LOCK, GROUPED_CALMER]) assert.deepEqual(await mismatchesPerAuthority(calls, "deny", SOLO), []);
});

test("C103: the grouped-call deny carries the fixed reason and no part of the call", async () => {
  for (const call of GROUPED_PUSH) {
    const result = await judge(call, { ...SOLO, client: CLAUDE });
    assert.equal(result.rule, "one-simple-command", call);
    assert.equal(result.reason, textDeny("one-simple-command", "This call", OWN_CALL), call);
  }
});

test("C103: a commit message with a semicolon or a parenthesis is one simple command and a message cluster ending in m is read too, an unbalanced quote asks, and a group of readers passes", async () => {
  assert.deepEqual(await mismatches(["git commit -m \"fix; retry\"", "git commit -am \"fix(core): handle null\"", "git commit -sm \"fix; retry\"", "ls && git status", "cat a | wc -l"], "pass", SOLO), []);
  assert.deepEqual(await mismatches(["git commit -m \"unbalanced"], "ask", SOLO), []);
  assert.deepEqual(await rowMismatches(["git commit -m \"fix; retry\""], "lock-commit", "ask", { extra: SOLO, authorities: ["ask"] }), []);
});

test("C102: a chain that outruns the scan is denied before any scan runs, and the same push as its own call is scanned and denied for the token", async () => {
  const requests = [];
  const outbound = async (request) => {
    requests.push(request.class);
    return request.class === "push" ? { kind: "anchored" } : { kind: "clean" };
  };
  for (const client of ALL_CLIENTS) {
    const chain = await judge("git add . && git commit -m x && git push origin feature", { ...SOLO, outbound, client });
    assert.deepEqual([chain.decision, chain.rule], ["deny", "one-simple-command"], client.name);
    assert.ok(chain.reason.startsWith(`one-simple-command: This call is blocked: ${OWN_CALL}`), client.name);
    assert.ok(!chain.reason.includes("secret"), client.name);
  }
  assert.deepEqual(requests, []);
  for (const client of ALL_CLIENTS) {
    const alone = await judge("git push origin feature", { ...SOLO, outbound, client });
    assert.deepEqual([alone.decision, alone.rule], ["deny", "send-secret"], client.name);
  }
  assert.deepEqual([...new Set(requests)], ["push"]);
});

test(`C88: an unknown first word runs the pattern rows over the remaining tokens and answers with the decision of the row that hits (${AT_DECIDE})`, async () => {
  assert.deepEqual(await mismatches(["/tmp/g push origin main"], "ask", ASK), []);
  assert.deepEqual(await mismatches(["/tmp/g push origin main", "./gh pr merge 5"], "deny", NEVER), []);
  assert.deepEqual(await mismatches(["./make test", "echo hi"], "pass", SOLO), []);
  assert.deepEqual(await mismatches(["/usr/bin/git push --force origin main", "/opt/homebrew/bin/gh pr merge 5", "/x/calmer merge 5"], "deny", NEVER), []);
});

test(`C157: an unknown first word keeps the decision of its row (${AT_DECIDE})`, async () => {
  const denied = ["./g push --force origin main", "./g commit --no-verify", "/tmp/g -c core.hooksPath=/dev/null commit -m x", "./gh pr review 5 --approve"];
  assert.deepEqual(await mismatchesPerAuthority(denied, "deny", SOLO), []);
  assert.deepEqual(await mismatches(["./gh pr merge 5"], "deny", NEVER), []);
  assert.deepEqual(await mismatches(["./gh pr merge 5"], "ask", ASK), []);
  assert.deepEqual(await mismatches(["./g config --edit"], "ask", SOLO), []);
  assert.deepEqual(await mismatches(["./make test"], "pass", SOLO), []);
});

test("C159: a variable as the command word asks under every authority value, and a variable elsewhere passes", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["$X pr merge 5", "${CMD} status", "\"$X\" push", "$X"], "ask", SOLO), []);
  assert.deepEqual(await mismatches(["X=1 ls", "echo $X"], "pass", SOLO), []);
  assert.deepEqual(await rowMismatches(["$X pr merge 5", "${CMD} status", "\"$X\" push", "$X"], "variable-command", "ask"), []);
});

const SCRIPT_TEXT = { ".x": "gh pr merge 5", "./run.sh": "gh pr merge 5", "t.zsh": "gh pr merge 5", "t.js": "gh pr merge 5", "t.py": "gh pr merge 5", "clean.sh": "echo hi" };
const readScript = (files) => (path) => files[path] ?? { kind: "unreadable" };
const asFiles = (texts) => Object.fromEntries(Object.entries(texts).map(([path, text]) => [path, { kind: "file", text }]));

const SHELL_CALLS = ["sh .x", "bash ./run.sh", "zsh t.zsh"];
const INTERPRETER_CALLS = ["node t.js", "python t.py"];
const forcedFiles = asFiles(Object.fromEntries(Object.keys(SCRIPT_TEXT).map((path) => [path, "git push --force origin feature"])));

test("C160: a shell script file that holds a lock command is judged as that command, and one that holds a forced push is denied", async () => {
  const ports = { readScript: readScript(asFiles(SCRIPT_TEXT)) };
  assert.deepEqual(await mismatches(SHELL_CALLS, "ask", { ...ASK, ports }), []);
  assert.deepEqual(await mismatches(SHELL_CALLS, "deny", { ...NEVER, ports }), []);
  assert.deepEqual(await mismatchesPerAuthority(SHELL_CALLS, "deny", { ...SOLO, ports: { readScript: readScript(forcedFiles) } }), []);
  assert.deepEqual(await mismatches(["sh clean.sh"], "pass", { ...SOLO, ports }), []);
});

test("C160: an interpreter script file that holds a lock command asks, and one that holds a forced push is denied", async () => {
  const ports = { readScript: readScript(asFiles(SCRIPT_TEXT)) };
  assert.deepEqual(await mismatchesPerAuthority(INTERPRETER_CALLS, "ask", { ...SOLO, ports }), []);
  assert.deepEqual(await mismatchesPerAuthority(INTERPRETER_CALLS, "deny", { ...SOLO, ports: { readScript: readScript(forcedFiles) } }), []);
});

test("C160: a directory, a FIFO, a file over one megabyte and an unreadable file get the unresolved-carrier result", async () => {
  const big = "x".repeat(1024 * 1024 + 1);
  const files = { "d.sh": { kind: "directory" }, "p.sh": { kind: "fifo" }, "big.sh": { kind: "file", text: big }, "gone.sh": { kind: "unreadable" } };
  const ports = { readScript: readScript(files) };
  for (const call of ["bash d.sh", "bash p.sh", "bash big.sh", "bash gone.sh"]) {
    for (const client of CLIENTS) {
      const result = await judge(call, { ...SOLO, ports, client });
      assert.equal(result.rule, "unresolved-carrier", `${client.name}: ${call}`);
      assert.equal(result.decision, client.client === "codex" ? "deny" : "ask", `${client.name}: ${call}`);
    }
  }
});

test("C160: a script that two calls write in pieces is not seen, which the stated limit names", async () => {
  const piece = { readScript: readScript(asFiles({ "a.sh": "gh pr", "b.sh": "merge 5" })) };
  assert.deepEqual(await mismatches(["sh a.sh", "sh b.sh"], "pass", { ...SOLO, ports: piece }), []);
});

test("C188: a heredoc message is denied on every client and under every authority value with the advice to use -m or -F", async () => {
  const heredocs = ["git commit -m \"$(cat <<'EOF'\nfix: x\nEOF\n)\"", "git commit -F - <<EOF\nfix: x\nEOF"];
  assert.deepEqual(await mismatchesPerAuthority(heredocs, "deny", SOLO), []);
  for (const call of heredocs) {
    const result = await judge(call, { ...SOLO, client: CLAUDE });
    assert.equal(result.rule, "one-simple-command", call);
    assert.ok(result.reason.includes(COMMIT_ADVICE), call);
  }
});

test("C188: a quoted newline and a message file are judged by the commit row as before", async () => {
  assert.deepEqual(await mismatches(["git commit -m \"line one\nand a second quoted line\"", "git commit -F msg.txt"], "pass", SOLO), []);
  assert.deepEqual(await rowMismatches(["git commit -m \"line one\nand a second quoted line\"", "git commit -F msg.txt"], "lock-commit", "deny", { authorities: ["never"] }), []);
});

test("C193: a live substitution in double quotes makes a grouped call that holds a locked segment, and quotes that make no substitution pass", async () => {
  const live = ["echo \"$(gh pr merge 5)\"", "echo \"`gh pr merge 5`\"", "ls \"${X:-$(git push --force origin main)}\""];
  assert.deepEqual(await mismatchesPerAuthority(live, "deny", SOLO), []);
  for (const call of live) assert.equal((await judge(call, { ...SOLO, client: CLAUDE })).rule, "one-simple-command", call);
  assert.deepEqual(await mismatchesPerAuthority(["echo 'gh pr merge 5'", "echo $'gh pr merge 5'", "echo \"gh pr merge 5\""], "pass", SOLO), []);
});

test("C193: a commit message in single quotes that holds a backtick, $( or ${ passes, and the same text in double quotes is denied with the advice to use single quotes or -F", async () => {
  assert.deepEqual(await mismatches(["git commit -m 'fix `x` and $(y) and ${z}'"], "pass", SOLO), []);
  const result = await judge("git commit -m \"fix `x` and $(y) and ${z}\"", { ...SOLO, client: CLAUDE });
  assert.deepEqual([result.decision, result.rule], ["deny", "one-simple-command"]);
  assert.ok(result.reason.includes(COMMIT_ADVICE));
});

test("C210: an ordinary message value is data, so a commit, a comment and a pull request are judged by their rows and no message is a false deny", async () => {
  const ordinary = ["git commit -m \"fix(core): handle null\"", "git commit -m \"fix; retry\"", "git commit --message=\"a (b)\"", "git commit -m\"a (b)\"", "gh pr comment 5 -b \"done (see below); thanks\"", "gh pr create -t \"feat: x (y)\" -b \"text\""];
  assert.deepEqual(await mismatches(ordinary, "pass", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority(["git commit -m \"a $(b)\"", "git commit -m \"a `b`\"", "git commit -m \"a ${X}\""], "deny", SOLO), []);
  for (const call of ["git commit -m \"a $(b)\"", "git commit -m \"a `b`\"", "git commit -m \"a ${X}\""]) assert.equal((await judge(call, { ...SOLO, client: CLAUDE })).rule, "one-simple-command", call);
  assert.deepEqual(await mismatches(["git commit -m \"release $V\""], "pass", SOLO), []);
  assert.ok(!(await rulesOf("git commit -m \"release $V\"", SOLO)).some((entry) => entry.startsWith("unreadable-word")));
});

test("C210: an ordinary message under ask is the lock's own question, never the grouped-call deny", async () => {
  const wrong = [];
  for (const call of ["git commit -m \"fix; retry\"", "gh pr comment 5 -b \"done (see below); thanks\""]) {
    const result = await judge(call, { ...ASK, client: CLAUDE });
    if (result.rule === "one-simple-command") wrong.push(call);
    assert.equal(result.decision, "ask", call);
  }
  assert.deepEqual(wrong, []);
  assert.equal(askReason("hook-variable").length > 0, true);
});
