import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";
import { redactText } from "../../plugins/calmer/skills/calmer/scripts/core/drift/redact.mjs";

test("the user and the password of an address are hidden, the scheme and the host stay", () => {
  assert.equal(redactText("git clone https://acme-ci:hunter2@host.example.test/x.git"), "git clone https://<user>@host.example.test/x.git");
  assert.equal(redactText("https://deploy@host.example.test/x"), "https://<user>@host.example.test/x");
  assert.equal(redactText("ssh://git@host.example.test:22/x"), "ssh://<user>@host.example.test:22/x");
});

test("an address with no user is not touched, and a mail address still becomes an email", () => {
  assert.equal(redactText("https://host.example.test/a@b/c"), "https://host.example.test/a@b/c");
  assert.equal(redactText("write to dana@example.test"), "write to <email>");
});

test("a home folder of another person is hidden after the tilde", () => {
  assert.equal(redactText("cd ~other-person/src and ~root/x and ~dev.ops"), "cd ~<user>/src and ~<user>/x and ~<user>");
});

test("a tilde that is a version range, a revision or the home folder is kept", () => {
  for (const kept of ["~1.2.3", "HEAD~3", "main~1", "~/x", "~", "a~b", "5 ~ 6", "npm i x@~1.2", "~.5"]) assert.equal(redactText(kept), kept, kept);
});

test("a user name of six or more characters is hidden with a digit or an underscore glued to it, a short one is not", () => {
  assert.equal(redactText("patricia9 patricia_old xpatricia patricia", { user: "patricia" }), "<user>9 <user>_old xpatricia <user>");
  assert.equal(redactText("dana9 dana", { user: "dana" }), "dana9 <user>");
});

test("a user name of exactly six characters is held to the letter rule and one of five is not", () => {
  assert.equal(redactText("abcdef9 abcde9", { user: "abcdef" }), "<user>9 abcde9");
  assert.equal(redactText("abcdef9 abcde9", { user: "abcde" }), "abcdef9 abcde9");
});

test("a user name next to a letter outside ASCII is still hidden, as before", () => {
  assert.equal(redactText("\u00e9patricia and patricia\u00e9", { user: "patricia" }), "\u00e9<user> and <user>\u00e9");
});

test("a user name of six or more characters is hidden in capitals too", () => {
  assert.equal(redactText("PATRICIA9 and Patricia_old", { user: "patricia" }), "<user>9 and <user>_old");
});

test("a token in the user part of an address stays a token", () => {
  const token = `ghp_${"a".repeat(20)}`;
  assert.equal(redactText(`https://${token}@github.com/x`), "https://<token>@github.com/x");
});

test("an address with the user part and the password is hidden through the bundle of a contribution too", () => {
  const found = buildBundle({ failing: { command: "x", output: "clone https://acme-ci:hunter2@host.example.test/x.git in ~other-person/src for patricia9" } }, { who: { home: "/Users/pat", user: "patricia" }, hide: [] });
  assert.equal(found.failing.output, "clone https://<user>@host.example.test/x.git in ~<user>/src for <user>9");
});
