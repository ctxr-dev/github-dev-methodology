import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { layerPath, stampOf } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { identityOf, localIdentity, parseRemote, repoId } from "../../plugins/calmer/skills/calmer/scripts/core/identity.mjs";
import { leaseChainDir, repoLayerDir, worktreesDir } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { tmpDir } from "./lib/tmp.mjs";

test("https, ssh and scp remotes give host, owner and repo with the host lowercased", () => {
  const expected = { host: "github.com", owner: "ctxr-dev", repo: "calmer" };
  for (const url of [
    "https://github.com/ctxr-dev/calmer.git", "https://GitHub.com/ctxr-dev/calmer", "https://github.com/ctxr-dev/calmer/", "git@github.com:ctxr-dev/calmer.git",
    "ssh://git@github.com/ctxr-dev/calmer.git", "ssh://git@github.com:22/ctxr-dev/calmer", "github.com:ctxr-dev/calmer",
  ]) assert.deepEqual(parseRemote(url), expected, url);
});

test("credentials in a remote never reach the identity", () => {
  const found = parseRemote("https://user:ghp_secrettoken@git.example.com/team/app.git");
  assert.deepEqual(found, { host: "git.example.com", owner: "team", repo: "app" });
  assert.equal(JSON.stringify(found).includes("secret"), false);
});

test("a remote that is not host/owner/repo gives no identity", () => {
  for (const url of ["", undefined, "/srv/git/repo.git", "../repo", "https://host/a/b/c", "https://host/onlyone", "https://host/a/..", "C:\\work\\repo"]) assert.equal(parseRemote(url), null, String(url));
});

test("a repository with no usable origin gets a stable local identity from its real path", (t) => {
  const root = tmpDir(t);
  mkdirSync(join(root, "a"));
  mkdirSync(join(root, "b"));
  const a = localIdentity(join(root, "a"));
  assert.match(a.repo, /^[0-9a-f]{16}$/);
  assert.deepEqual(a, localIdentity(join(root, "a")));
  assert.notEqual(a.repo, localIdentity(join(root, "b")).repo);
  assert.deepEqual(identityOf({ root: join(root, "a"), originUrl: "" }), a);
  assert.equal(repoId(a), `local/${a.repo}`);
});

test("identityOf prefers the origin and repoId joins host, owner and repo", (t) => {
  const identity = identityOf({ root: tmpDir(t), originUrl: "git@git.example.com:team/app.git" });
  assert.equal(repoId(identity), "git.example.com/team/app");
});

test("owner and repository are lower case like the host, whatever the case of the remote", () => {
  const expected = { host: "github.com", owner: "acme", repo: "shop" };
  for (const url of ["git@github.com:Acme/Shop.git", "https://GitHub.com/ACME/SHOP/", "ssh://git@github.com:22/Acme/shop.git", "github.com:acme/Shop", "https://github.com/acme/shop"]) assert.deepEqual(parseRemote(url), expected, url);
});

test("two spellings of one remote give one repository id, one folder for every identity-keyed path and one stamp", (t) => {
  const home = tmpDir(t);
  const [spelled, plain] = ["git@github.com:Acme/Shop.git", "https://github.com/acme/shop"].map((originUrl) => identityOf({ root: home, originUrl }));
  assert.deepEqual(spelled, plain);
  assert.equal(repoId(spelled), "github.com/acme/shop");
  assert.equal(repoLayerDir(home, spelled), repoLayerDir(home, plain));
  assert.equal(worktreesDir(home, spelled), worktreesDir(home, plain));
  assert.equal(leaseChainDir(home, spelled, "42"), leaseChainDir(home, plain, "42"));
  for (const scope of ["org", "repo"]) {
    assert.equal(layerPath(home, scope, spelled), layerPath(home, scope, plain));
    assert.equal(stampOf(scope, spelled), stampOf(scope, plain));
  }
});
