import assert from "node:assert/strict";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { decideOutbound } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { DATA_DIR } from "./helpers.mjs";
import { CLEAN_FORMS, EQUALS_FORMS, IMAGE_PUSH_FORMS, NETWORK_REDIRECT_FORMS, NETWORK_SESSION_FORMS, NOT_A_SEND, PUBLISH_FORMS, SENDER_FORMS } from "./send-readers-forms.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const texts = readCopy(DATA_DIR);
const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const decide = (client, command) => decideOutbound({ client, call: { kind: "bash", command }, masker, texts, env: {} });

test("the outbound scan reads a token in every publish spelling, image push, sender and network redirect, and denies it without printing it", async () => {
  const forms = [...PUBLISH_FORMS, ...IMAGE_PUSH_FORMS, ...SENDER_FORMS, ...NETWORK_REDIRECT_FORMS, ...NETWORK_SESSION_FORMS];
  for (const client of CLIENTS) {
    for (const command of forms) {
      const result = await decide(client, command);
      assert.equal(result.decision, "deny", `${client}: ${command}: ${result.reason}`);
      assert.equal(result.send, true, `${client}: ${command}`);
      assert.ok(!String(result.reason).includes(SEED), `${client}: ${command}`);
      assert.ok(!/could not read/.test(String(result.reason)), `${client}: ${command}: ${result.reason}`);
    }
  }
});

test("a program that zsh names with =word is read as the program, and gets the answer of the same call without the equals sign", async () => {
  for (const command of EQUALS_FORMS) {
    const named = await decide("claude", command);
    const plain = await decide("claude", command.replace(/^=/, ""));
    assert.equal(named.decision, "deny", command);
    assert.equal(named.decision, plain.decision, command);
    assert.equal(named.send, plain.send, command);
  }
  const unreadNamed = await decide("claude", "=aws s3 cp t.txt s3://bucket/key");
  const unreadPlain = await decide("claude", "aws s3 cp t.txt s3://bucket/key");
  assert.notEqual(unreadPlain.decision, "allow");
  assert.equal(unreadNamed.decision, unreadPlain.decision);
  assert.equal(unreadNamed.reason, unreadPlain.reason);
});

test("a clean send, publish or redirect call is read and allowed with no question about a part that was not read", async () => {
  for (const command of CLEAN_FORMS) {
    const result = await decide("claude", command);
    assert.equal(result.decision, "allow", `${command}: ${result.reason}`);
  }
});

test("a call of a program that is not a send is not read for a token", async () => {
  for (const command of NOT_A_SEND) {
    const result = await decide("claude", command);
    assert.equal(result.send, false, `${command}: ${result.reason}`);
    assert.equal(result.decision, "allow", command);
  }
});
