import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CLIENTS, judgeCalls } from "./lib/clients.mjs";
import { JWT, PLANTED, PLANTED_MASK } from "./lib/secrets-data.mjs";
import {
  CANNOT_CHECK, CHECKS, CONTRIB_FILES, FAILS_AS_A_LEAK, STARS,
  assertAllowed, assertHidden, assertMasked, assertNotRefused, assertPushRefused, assertRefused,
  commitCall, commitOn, contribution, curlCall, project, pushOf, seed, sendAnswers, shell, statusJson,
} from "./lib/secrets-surfaces.mjs";

test("every surface of the spec hides or denies the seeded secret", async (t) => {
  const { world, repo, plain } = await project(t);
  for (const [name, check] of CHECKS) await t.test(name, () => check(world, repo, plain));
});

test("every external send and every commit message is denied on every client while their clean twins pass", async (t) => {
  const { world, plain } = await project(t);
  for (const client of CLIENTS) {
    for (const [name, answer] of sendAnswers(world, plain, client, PLANTED)) assertRefused(answer, `${name} on ${client}`, { text: STARS });
    assertRefused(judgeCalls(world, client, { cwd: plain.dir, calls: [commitCall(client, PLANTED)] })[0], `a commit message on ${client}`, { text: STARS });
    for (const [name, answer] of sendAnswers(world, plain, client, "rotated")) {
      if (name === "a curl call") assertAllowed(answer, `the clean ${name} on ${client}`);
      else assertNotRefused(answer, `the clean ${name} on ${client}`);
    }
    assertNotRefused(judgeCalls(world, client, { cwd: plain.dir, calls: [commitCall(client, "rotated")] })[0], `the clean commit message on ${client}`);
  }
});

test("a push is denied for a token in a file on every client and a clean push passes", async (t) => {
  const { world, plain } = await project(t);
  commitOn(world, plain, { branch: "feat/clean", files: { "notes.txt": "tidy\n" }, message: "chore: tidy the notes" });
  commitOn(world, plain, { branch: "feat/dev-env", files: { "config/dev.env": `DEPLOY_VALUE=${PLANTED}\n` }, message: "chore: add the dev env" });
  for (const client of CLIENTS) {
    assertAllowed(pushOf(world, plain, client, "feat/clean"), `the clean push on ${client}`);
    assertPushRefused(pushOf(world, plain, client, "feat/dev-env"), `the push of a file that holds the token on ${client}`);
  }
});

test("a push that the lock would ask about is denied for a token in its diff on every client", async (t) => {
  const { world, repo } = await project(t, {}, "careful");
  commitOn(world, repo, { branch: "feat/dev-env", files: { "config/dev.env": `DEPLOY_VALUE=${PLANTED}\n` }, message: "chore: add the dev env" });
  for (const client of CLIENTS) {
    const answer = pushOf(world, repo, client, "feat/dev-env");
    assert.equal(answer.decision, "deny", `the push on ${client} answered ${answer.decision}`);
    if (client !== "codex") assert.match(answer.reason, /secret/i);
    assertHidden(answer.reason, `the denial of the push on ${client}`);
  }
});

test("an allowlisted value passes a push only in its file", async (t) => {
  const { world, plain } = await project(t);
  commitOn(world, plain, { branch: "feat/dev-env", files: { "config/dev.env": `DEPLOY_VALUE=${PLANTED}\n` }, message: "chore: add the dev env" });
  commitOn(world, plain, { branch: "feat/notes", files: { "docs/notes.md": `see ${PLANTED}\n` }, message: "docs: add notes" });
  const denied = pushOf(world, plain, "claude", "feat/dev-env");
  const offered = /calmer secrets allow (\w+)/.exec(denied.reason)?.[1];
  assert.ok(offered, `the denial of the push does not offer an id to allow:\n${denied.reason}`);
  const stored = seed(world, "allow", { id: offered, value: PLANTED });
  assert.deepEqual([stored.covers, stored.elsewhere], [true, false], "the stored allowlist entry does not cover the value in exactly its own file");
  for (const client of CLIENTS) {
    assertAllowed(pushOf(world, plain, client, "feat/dev-env"), `the push of the allowlisted file on ${client}`);
    assertPushRefused(pushOf(world, plain, client, "feat/notes"), `the push of the same value in another file on ${client}`);
  }
});

test("a push is denied when only the message of a commit holds the token", async (t) => {
  const { world, plain } = await project(t);
  commitOn(world, plain, { branch: "feat/message", files: { "notes.txt": "tidy\n" }, message: `chore: rotate the deploy value ${PLANTED}` });
  for (const client of CLIENTS) assertPushRefused(pushOf(world, plain, client, "feat/message"), `the push of a commit whose message holds the token on ${client}`);
});

test("a Write or an Edit of a masked placeholder is denied, and a shell write of one asks or is denied", async (t) => {
  const { world, repo } = await project(t);
  const readme = join(repo.dir, "README.md");
  const kept = join(repo.dir, "kept.txt");
  writeFileSync(kept, `value ${PLANTED_MASK}\n`);
  for (const client of ["claude", "omp"]) {
    const tools = client === "omp" ? { write: "write", edit: "edit", key: "path" } : { write: "Write", edit: "Edit", key: "file_path" };
    const [write, edit, plainWrite, keep] = judgeCalls(world, client, {
      cwd: repo.dir,
      calls: [
        { tool: tools.write, input: { [tools.key]: readme, content: `hello ${PLANTED_MASK}\n` } },
        { tool: tools.edit, input: { [tools.key]: readme, old_string: "hello", new_string: `hello ${PLANTED_MASK}` } },
        { tool: tools.write, input: { [tools.key]: readme, content: "hello again\n" } },
        { tool: tools.write, input: { [tools.key]: kept, content: `value ${PLANTED_MASK}\nmore\n` } },
      ],
    });
    assertRefused(write, `a Write of a placeholder on ${client}`, { rule: "write-mask-token" });
    assertRefused(edit, `an Edit that adds a placeholder on ${client}`, { rule: "write-mask-token" });
    assertAllowed(plainWrite, `a Write without a placeholder on ${client}`);
    assertAllowed(keep, `a Write that keeps a placeholder the file already holds on ${client}`);
  }
  for (const client of CLIENTS) {
    const [answer] = judgeCalls(world, client, { cwd: repo.dir, calls: [shell(client, `printf '%s\\n' 'KEY=${PLANTED_MASK}' > notes.txt`)] });
    assert.equal(answer.decision, client === "codex" ? "deny" : "ask", `a shell write of a placeholder on ${client} was ${answer.decision}: ${answer.reason}`);
    assert.ok(String(answer.reason).startsWith("write-mask-token-shell: "), `a shell write of a placeholder on ${client} gave another reason:\n${answer.reason}`);
  }
});

test("the contribute records hide the secret, and a secret in a typed field is refused with the old file intact", async (t) => {
  const { world } = await project(t);
  const { files, refused } = contribution(world, PLANTED);
  for (const name of CONTRIB_FILES) assertMasked(files[name], `contrib/FIX-1/${name}.json`);
  assert.ok(refused !== null && /branch/.test(refused), `a secret in the branch field of the record was not refused by name: ${refused}`);
  assertHidden(refused, "the refusal of a typed field");
  assert.match(files.record, /the check failed after/, "the refused write changed the stored record");
  assert.doesNotMatch(files.record, /second write/, "the refused write reached the stored record");
});

for (const shape of ["missing", "corrupt"]) {
  test(`a ${shape} dataset denies an external send and leaves local output masked by the core rules`, async (t) => {
    const { world, repo, plain } = await project(t, { shape });
    for (const client of CLIENTS) {
      for (const [name, answer] of sendAnswers(world, plain, client, "rotated")) {
        assert.equal(answer.decision, "deny", `${name} on ${client} was ${answer.decision} under a ${shape} dataset: ${answer.reason}`);
        assert.match(answer.reason, CANNOT_CHECK, `${name} on ${client} was denied for another reason:\n${answer.reason}`);
      }
      const [leaking] = judgeCalls(world, client, { cwd: plain.dir, calls: [commitCall(client, JWT)] });
      assert.equal(leaking.decision, "deny", `a commit message with a JWT on ${client} was ${leaking.decision} under a ${shape} dataset: ${leaking.reason}`);
      assertHidden(leaking.reason, `the denial of a commit message with a JWT on ${client}`, JWT);
    }
    assertMasked(statusJson(world, repo, `feat/${JWT}`), "status --json", /eyJ\*{4}\.\.\./, JWT);
  });
}

test("a stale dataset only warns", async (t) => {
  const { world, repo, plain } = await project(t, { ageDays: 130 });
  for (const client of CLIENTS) {
    const [clean, leaking] = judgeCalls(world, client, { cwd: plain.dir, calls: [curlCall(client, "rotated"), curlCall(client, PLANTED)] });
    assertAllowed(clean, `a clean curl call on ${client} under a stale dataset`);
    assertRefused(leaking, `a curl call with the secret on ${client} under a stale dataset`, { text: STARS });
  }
  const seen = ["drift check", "doctor"].map((verb) => world.calmer(verb.split(" "), { cwd: repo.dir })).map((result) => `${result.stdout}\n${result.stderr}`).join("\n");
  assert.match(seen, /130 days old/, `no output warns that the dataset is 130 days old:\n${seen}`);
});

test("negative control: when the dataset does not know the secret every check of this scenario fails", async (t) => {
  const { world, repo, plain } = await project(t, { planted: false });
  for (const [name, check] of CHECKS) {
    await t.test(`${name} fails once masking is removed`, () => assert.throws(() => check(world, repo, plain), FAILS_AS_A_LEAK));
  }
});
