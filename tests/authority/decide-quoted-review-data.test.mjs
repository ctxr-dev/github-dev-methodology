import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, EXPECTED } from "./lib/judge-kit.mjs";
import { ANSWERS, judge } from "./lib/guard-rows.mjs";

const QUOTED_REVIEWS = ['gh pr review 5 "$F"', 'gh pr review "$F" 5', 'gh pr review 5 --body x "$F"'];
const NAMED_APPROVALS = ["gh pr review 5 --approve", "gh pr review 5 -a", "gh pr review 5 --approve --body ok", 'gh pr review 5 --approve "$F"'];
const UNREADABLE_REVIEWS = ["gh pr review 5 $F", "gh pr review 5 --appro$@ve"];

const seen = (call, answer, client) => judge(call, answer, { client: client.client, cap: client.cap });

test("C211: on the real guard data a double-quoted variable on a review takes the decision of the review row, not the always-deny of an approval that it may hold", async () => {
  for (const client of CLIENTS) {
    for (const call of QUOTED_REVIEWS) {
      const asked = await seen(call, "ask", client);
      assert.equal(asked.decision, EXPECTED.ask(client), `${client.name} ask: ${call} -> ${asked.decision} ${asked.rule}`);
      assert.equal(asked.rule, "lock-pr-review", `${client.name} ask: ${call}`);
      const never = await seen(call, "never", client);
      assert.equal(never.decision, "deny", `${client.name} never: ${call}`);
      assert.equal(never.rule, "lock-pr-review", `${client.name} never: ${call}`);
    }
  }
});

test("C211: on the real guard data a review that names its approval is still denied under every authority value and on every client", async () => {
  for (const answer of ANSWERS) {
    for (const client of CLIENTS) {
      for (const call of NAMED_APPROVALS) {
        const result = await seen(call, answer, client);
        assert.equal(result.decision, "deny", `${client.name} ${answer}: ${call}`);
      }
    }
  }
});

test("C211: on the real guard data an unquoted word that the shell builds on a review is still denied under every authority value and on every client", async () => {
  for (const answer of ANSWERS) {
    for (const client of CLIENTS) {
      for (const call of UNREADABLE_REVIEWS) {
        const result = await seen(call, answer, client);
        assert.equal(result.decision, "deny", `${client.name} ${answer}: ${call}`);
      }
    }
  }
});
