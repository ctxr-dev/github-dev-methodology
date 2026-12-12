import assert from "node:assert/strict";
import { test } from "node:test";
import { botNamed, identityOf, teamNamed } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/identity.mjs";

test("a bot is named login[bot] once, whatever letter case the suffix has", () => {
  assert.equal(botNamed("dependabot"), "dependabot[bot]");
  assert.equal(botNamed("dependabot[bot]"), "dependabot[bot]");
  assert.equal(botNamed("renovate[BOT]"), "renovate[BOT]");
});

test("a team is named org/slug once, and a missing org leaves the slug as it is", () => {
  assert.equal(teamNamed("acme", "core"), "acme/core");
  assert.equal(teamNamed("acme", "acme/core"), "acme/core");
  assert.equal(teamNamed(undefined, "core"), "core");
  assert.equal(teamNamed("", "core"), "core");
});

test("an identity is the kind and the lower-case name, and a bot ignores its suffix", () => {
  assert.equal(identityOf("bot", "Copilot[bot]"), identityOf("bot", "copilot"));
  assert.equal(identityOf("team", "Acme/Core"), identityOf("team", "acme/core"));
  assert.notEqual(identityOf("human", "copilot[bot]"), identityOf("bot", "copilot[bot]"));
  assert.notEqual(identityOf("team", "acme/core"), identityOf("human", "acme/core"));
});
