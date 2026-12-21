import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenPrefixOf } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/environment.mjs";
import { readLogin } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/no-barrier.mjs";

const CLASSIC = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const ENTERPRISE_ONLY = "ghp_ENTERPRISEENTERPRISEENTERPRISE0123";

function hostAwareGh(shellHost) {
  const seen = [];
  const run = (tool, args, options = {}) => {
    seen.push({ tool, args, env: options.env });
    const host = options.env?.GH_HOST ?? shellHost;
    return host === "github.com" ? { status: 1, stdout: "", stderr: "no oauth token" } : { status: 0, stdout: `${ENTERPRISE_ONLY}\n`, stderr: "" };
  };
  return { seen, ports: { exec: { run }, cwd: "/work" } };
}

test("R5-OU-34: the token class that doctor prints is the one of github.com, whatever GH_HOST the shell holds", () => {
  const { seen, ports } = hostAwareGh("ghe.example.invalid");
  assert.equal(tokenPrefixOf(ports), "");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].env.GH_HOST, "github.com");
  assert.deepEqual(seen[0].args, ["auth", "token"]);
});

test("R5-OU-34: the second read of the login in the default folder is pinned to github.com too", () => {
  const { seen, ports } = hostAwareGh("ghe.example.invalid");
  assert.equal(readLogin(ports), "none");
  assert.equal(seen[0].env.GH_HOST, "github.com");
  assert.ok("GH_TOKEN" in seen[0].env && seen[0].env.GH_TOKEN === undefined);
});

test("R5-OU-34: a classic token of github.com is still found under a foreign GH_HOST of the shell", () => {
  const ports = { exec: { run: (tool, args, options) => (options.env.GH_HOST === "github.com" ? { status: 0, stdout: `${CLASSIC}\n`, stderr: "" } : { status: 1, stdout: "", stderr: "" }) }, cwd: "/work" };
  assert.equal(tokenPrefixOf(ports), CLASSIC.slice(0, 12));
  assert.equal(readLogin({ ...ports }), "found");
});
