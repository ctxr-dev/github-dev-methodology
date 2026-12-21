import assert from "node:assert/strict";
import { test } from "node:test";
import { PERMISSIONS, decisionOf, leasedFacts } from "./lib/matrix-kit.mjs";

const FORMER = ["github", "dev", "methodology"].join("-");
const CURRENT_URL = "https://github.com/ctxr-dev/calmer.git";
const CURRENT_SCP = "git@github.com:ctxr-dev/calmer.git";
const FORMER_URL = `https://github.com/ctxr-dev/${FORMER}.git`;
const FORMER_SCP = `git@github.com:ctxr-dev/${FORMER}.git`;
const FORMER_SSH_443 = `ssh://git@ssh.github.com:443/CTXR-DEV/${FORMER}.git`;
const CALL = "git push origin feat/x";

const worldOf = (origin, push) => ({
  permissions: { ...PERMISSIONS, push: "scoped" },
  gitFacts: leasedFacts({ remoteReading: (operand) => ({ origin, push: operand === "origin" ? push : null }) }),
});

const ONE_REPOSITORY = [
  ["an origin by the former name and a push address by the current name", FORMER_URL, [CURRENT_URL]],
  ["an origin by the current name and a push address by the former name", CURRENT_URL, [FORMER_URL]],
  ["an origin by the current name and a push address by the former name in scp form", CURRENT_URL, [FORMER_SCP]],
  ["an origin by the former name and a push address by the current name in scp form", FORMER_SCP, [CURRENT_SCP]],
  ["an origin by the current name and a push address by the former name over ssh on port 443", CURRENT_URL, [FORMER_SSH_443]],
  ["an origin and a push address that each use one of the two names", CURRENT_URL, [CURRENT_URL, FORMER_URL, FORMER_SSH_443]],
];

const ANOTHER_REPOSITORY = [
  ["a fork origin and a push address by the current name of the upstream", "https://github.com/alex/calmer.git", [CURRENT_URL]],
  ["a fork origin and a push address by the former name of the upstream", "https://github.com/alex/calmer.git", [FORMER_URL]],
  ["an upstream origin and a push address of a fork by the current name", CURRENT_URL, ["https://github.com/alex/calmer.git"]],
  ["an upstream origin and a push address of a fork by the former name", CURRENT_URL, [`https://github.com/alex/${FORMER}.git`]],
  ["an upstream origin and a push address of a sibling repository", CURRENT_URL, ["https://github.com/ctxr-dev/calmer-tools.git"]],
  ["an upstream origin and a push address that also pushes to a fork", CURRENT_URL, [CURRENT_URL, "https://github.com/alex/calmer.git"]],
  ["an upstream origin and a push address on a host that only ends in the letters of github.com", CURRENT_URL, [`https://github.com.evil.example/ctxr-dev/${FORMER}.git`]],
  ["an origin of another owner and a push address of the former name under that owner", "https://github.com/acme/widgets.git", [`https://github.com/acme/${FORMER}.git`]],
];

test("a scoped push of the leased branch is allowed to a remote whose push address names the origin by the other name of the upstream", async () => {
  for (const [name, origin, push] of ONE_REPOSITORY) assert.equal(await decisionOf(CALL, worldOf(origin, push)), "allow", name);
});

test("a scoped push of the leased branch to an address that names the origin by the other name of the upstream is allowed", async () => {
  const world = worldOf(CURRENT_URL, null);
  for (const address of [FORMER_URL, FORMER_SCP, FORMER_SSH_443]) assert.equal(await decisionOf(`git push ${address} feat/x`, world), "allow", address);
});

test("a scoped push asks when the remote pushes to a repository that is not the origin, though one of the two is a name of the upstream", async () => {
  for (const [name, origin, push] of ANOTHER_REPOSITORY) assert.equal(await decisionOf(CALL, worldOf(origin, push)), "ask", name);
});

test("a scoped push to an address of another repository asks, though the origin is the upstream", async () => {
  const world = worldOf(CURRENT_URL, null);
  for (const address of ["https://github.com/alex/calmer.git", `https://github.com/alex/${FORMER}.git`, "https://github.com/ctxr-dev/calmer-tools.git"]) assert.equal(await decisionOf(`git push ${address} feat/x`, world), "ask", address);
});
