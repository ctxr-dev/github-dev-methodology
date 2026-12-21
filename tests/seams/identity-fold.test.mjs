import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalHost, decodedSegments, identityOf, isUpstream, parseRemote, repoId } from "../../plugins/calmer/skills/calmer/scripts/core/identity.mjs";
import { UPSTREAM_ALIASES, UPSTREAM_TARGET } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { tmpDir } from "./lib/tmp.mjs";

const PLAIN = { host: "github.com", owner: "ctxr-dev", repo: "calmer" };

const SPELLINGS = Object.freeze([
  "ssh://git@ssh.github.com:443/ctxr-dev/calmer.git",
  "git@ssh.github.com:ctxr-dev/calmer.git",
  "https://www.github.com/ctxr-dev/calmer.git",
  "https://x.github.com/ctxr-dev/calmer",
  "https://api.github.com/ctxr-dev/calmer",
  "https://user@github.com/ctxr-dev/calmer",
  "https://user:secret@github.com:443/ctxr-dev/calmer",
  "https://GITHUB.COM./ctxr-dev/calmer",
  "https://github.com/Ctxr-Dev/Calmer.GIT",
  "https://github.com./ctxr-dev/calmer/",
  "https://github.com/ctxr-dev%2Fcalmer.git",
  "https://github.com/ctxr-dev/%63almer",
]);

test("every spelling that git and gh fold to github.com names one host, one owner and one repository", () => {
  for (const url of SPELLINGS) assert.deepEqual(parseRemote(url), PLAIN, url);
});

test("a host that only ends in the letters of github.com stays another host", () => {
  for (const [url, host] of [["https://notgithub.com/a/b", "notgithub.com"], ["https://github.com.evil.example/a/b", "github.com.evil.example"], ["https://ghe.example.com/a/b", "ghe.example.com"], ["git@github.example.com:a/b.git", "github.example.com"]]) {
    assert.deepEqual(parseRemote(url), { host, owner: "a", repo: "b" }, url);
  }
});

test("a path that does not decode or that decodes to a dot segment gives no identity", () => {
  for (const url of ["https://github.com/a/%zz", "https://github.com/a/%2e%2e", "https://github.com/%2e/b"]) assert.equal(parseRemote(url), null, url);
});

test("the canonical host drops credentials, port, case and a trailing dot, and folds every github.com name", () => {
  assert.equal(canonicalHost("User@WWW.GitHub.com.:443"), "github.com");
  assert.equal(canonicalHost("ssh.github.com:443"), "github.com");
  assert.equal(canonicalHost("ghe.example.com:8443"), "ghe.example.com");
  assert.equal(canonicalHost("github.com.evil.example"), "github.com.evil.example");
  for (const text of ["", "   ", ".", "[::1]", undefined, null]) assert.equal(canonicalHost(text), null, String(text));
});

test("path segments are decoded before they are split, and an escape that does not decode gives none", () => {
  assert.deepEqual(decodedSegments("/ctxr-dev%2Fcalmer/pull/7"), ["ctxr-dev", "calmer", "pull", "7"]);
  assert.deepEqual(decodedSegments("/ctxr-dev/%63almer/"), ["ctxr-dev", "calmer"]);
  assert.equal(decodedSegments("/a/%zz"), null);
});

test("the upstream is the new name and every alias, on any spelling of its host", () => {
  assert.equal(UPSTREAM_ALIASES.length, 1);
  const [alias] = UPSTREAM_ALIASES;
  assert.notEqual(alias, UPSTREAM_TARGET);
  assert.equal(isUpstream(parseRemote(`https://${UPSTREAM_TARGET}`)), true);
  assert.equal(isUpstream(parseRemote(`https://${alias}`)), true);
  assert.equal(isUpstream({ host: "WWW.GitHub.com", owner: "CTXR-dev", repo: "Calmer" }), true);
  assert.equal(isUpstream({ host: "ssh.github.com", owner: "ctxr-dev", repo: alias.split("/")[2] }), true);
});

test("a repository that is not the upstream is not named as the upstream", () => {
  for (const identity of [null, undefined, "github.com/ctxr-dev/calmer", {}, { host: "ghe.example.com", owner: "ctxr-dev", repo: "calmer" }, { host: "github.com", owner: "ctxr-dev", repo: "calmer-tools" }, { host: "github.com", owner: "someone", repo: "calmer" }, { host: "github.com.evil.example", owner: "ctxr-dev", repo: "calmer" }]) {
    assert.equal(isUpstream(identity), false, JSON.stringify(identity));
  }
});

test("two spellings of one github.com remote are one repository id", (t) => {
  const root = tmpDir(t);
  const ids = ["ssh://git@ssh.github.com:443/Acme/Shop.git", "https://www.github.com/acme/shop", "git@github.com:acme/shop.git"].map((originUrl) => repoId(identityOf({ root, originUrl })));
  assert.deepEqual(ids, ["github.com/acme/shop", "github.com/acme/shop", "github.com/acme/shop"]);
});
