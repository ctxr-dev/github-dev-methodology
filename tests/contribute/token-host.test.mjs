import assert from "node:assert/strict";
import { test } from "node:test";
import { upstreamWorld } from "./lib/upstream-world.mjs";

const tokenReads = (world) => world.exec.calls.filter((call) => call.tool === "gh" && call.args[0] === "auth" && call.args[1] === "token");

test("R5-OU-34: the token class of the viewer is read with GH_HOST set to the host of the upstream", async (t) => {
  const world = upstreamWorld(t);
  await world.upstream.viewer();
  const reads = tokenReads(world);
  assert.equal(reads.length, 1);
  assert.equal(reads[0].options.env?.GH_HOST, "github.com");
  assert.deepEqual(reads[0].args, ["auth", "token"]);
});

test("R5-OU-34: the token read adds no --hostname argument, as D1132 says of every other gh call", async (t) => {
  const world = upstreamWorld(t);
  await world.upstream.viewer();
  assert.equal(tokenReads(world)[0].args.includes("--hostname"), false);
});
