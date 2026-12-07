import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { dockerArgs, imageRef, main } from "../tools/gate/check-outside.mjs";
import { makeRepo, put } from "./helpers.mjs";

function fakeDocker(status = 0) {
  const calls = [];
  return { calls, spawn: (command, args, options) => { calls.push({ command, args, options }); return { status }; } };
}

test("the container is offline, read-only, limited and fed the archive on stdin", async () => {
  const repo = makeRepo();
  put(repo.root, "untracked.txt", "never committed\n");
  const { calls, spawn } = fakeDocker();
  assert.equal(await main([], bufferIo({ cwd: repo.root }), { spawn }), 0);
  const [{ command, args, options }] = calls;
  const line = args.join(" ");
  assert.equal(command, "docker");
  for (const fragment of ["--network none", "--read-only", "--tmpfs /tmp:rw,exec,nosuid,size=256m", "--pids-limit 118", "--memory 658m", "--memory-swap 658m", "--user node", "-e HOME=/tmp", "-w /tmp", "--test-concurrency=2"]) {
    assert.ok(line.includes(fragment), `missing ${fragment}: ${line}`);
  }
  assert.ok(args.includes("-i"));
  assert.deepEqual(args.filter((arg) => /^(-v|--volume|--mount)(=|$)/.test(arg)), []);
  assert.match(args.find((arg) => arg.startsWith("node@")), /^node@sha256:[0-9a-f]{64}$/);
  assert.ok(Buffer.isBuffer(options.input) && options.input.includes("src/app.mjs"));
  assert.equal(options.input.includes("untracked.txt"), false);
});

test("the image is the non-slim Node 22 one that carries git and ps, with its Node version recorded", () => {
  const images = JSON.parse(readFileSync(new URL("../tools/gate/images.json", import.meta.url), "utf8"));
  assert.doesNotMatch(images.images[images.outside], /slim/);
  assert.match(images.nodeVersions[images.outside], /^22\.\d+\.\d+$/);
});

test("the test concurrency of the container command comes from images.json", () => {
  const args = dockerArgs({ image: "img@sha256:" + "a".repeat(64), limits: { pids: 1, memory: "1m", tmpfs: "1m", testConcurrency: 3 } });
  assert.match(args.at(-1), /--test-concurrency=3 /);
});

test("the exit status of the container is the exit status of the command", async () => {
  const repo = makeRepo();
  assert.equal(await main([], bufferIo({ cwd: repo.root }), { spawn: fakeDocker(1).spawn }), 1);
});

test("a docker that cannot start is a failure with a message", async () => {
  const repo = makeRepo();
  const io = bufferIo({ cwd: repo.root });
  const spawn = () => ({ error: new Error("spawn docker ENOENT") });
  assert.equal(await main([], io, { spawn }), 1);
  assert.match(io.stderr(), /docker could not run: spawn docker ENOENT/);
});

test("an image that a tag alone names is refused", () => {
  assert.throws(() => imageRef("x", { x: "node:22.22.3-bookworm-slim" }), /not pinned by digest/);
  assert.throws(() => imageRef("missing", {}), /not pinned by digest/);
  assert.match(imageRef(), /@sha256:[0-9a-f]{64}$/);
});

test("dockerArgs puts the image before the command and keeps the limits from images.json", () => {
  const args = dockerArgs({ image: "img@sha256:" + "a".repeat(64) });
  const index = args.indexOf("img@sha256:" + "a".repeat(64));
  assert.deepEqual(args.slice(index + 1, index + 3), ["sh", "-c"]);
  assert.ok(args.indexOf("--memory") < index && args.indexOf("--memory-swap") < index);
});

test("an argument is a usage error", async () => {
  assert.equal(await main(["--all"], bufferIo(), { spawn: fakeDocker().spawn }), 64);
});
