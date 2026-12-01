import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MAX_BODY_CHARS } from "../../plugins/calmer/skills/calmer/scripts/core/authority/gh-api.mjs";
import { readRegularFile } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-files.mjs";
import { ASK_ANSWER, CLIENTS, hookWorld, judge } from "./lib/hook-world.mjs";

const QUERY = "query { viewer { login } }\n";
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;
const FILE_CALL = "gh api graphql -F query=@q.graphql";

for (const { client, session } of CLIENTS) {
  test(`a graphql body in a file of the working folder is read and asks on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    writeFileSync(join(world.worktree, "q.graphql"), QUERY);
    const answer = await judge(world, client, FILE_CALL);
    assert.equal(answer.d, ASK_ANSWER[client], answer.r);
    assert.equal(ruleOf(answer), "ask-gh-graphql-body");
  });

  test(`a body file that the payload folder names is read from that folder and not from the hook folder on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    writeFileSync(join(world.worktree, "q.graphql"), QUERY);
    assert.notEqual(process.cwd(), world.worktree);
    const answer = await judge(world, client, FILE_CALL, { cwd: world.worktree });
    assert.notEqual(ruleOf(answer), "api-unreadable", answer.r);
  });

  test(`a graphql body in a file by an absolute path is read on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const away = mkdtempSync(join(tmpdir(), "calmer-body-"));
    writeFileSync(join(away, "q.graphql"), QUERY);
    const answer = await judge(world, client, `gh api graphql -F query=@${join(away, "q.graphql")}`);
    assert.equal(ruleOf(answer), "ask-gh-graphql-body", answer.r);
  });

  test(`a missing body file is denied as unreadable on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const answer = await judge(world, client, "gh api graphql -F query=@missing.graphql");
    assert.equal(answer.d, "deny", answer.r);
    assert.equal(ruleOf(answer), "api-unreadable");
  });

  test(`a body that is a folder is denied as unreadable on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    mkdirSync(join(world.worktree, "q.graphql"));
    const answer = await judge(world, client, FILE_CALL);
    assert.equal(answer.d, "deny", answer.r);
    assert.equal(ruleOf(answer), "api-unreadable");
  });

  test(`a body file over the size cap is denied as unreadable on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    writeFileSync(join(world.worktree, "q.graphql"), "q".repeat(MAX_BODY_CHARS + 1));
    const answer = await judge(world, client, FILE_CALL);
    assert.equal(answer.d, "deny", answer.r);
    assert.equal(ruleOf(answer), "api-unreadable");
  });

  test(`a body read from standard input is denied as unreadable on ${client}`, async (t) => {
    const world = await hookWorld(t, { session });
    const answer = await judge(world, client, "gh api graphql -F query=@-");
    assert.equal(answer.d, "deny", answer.r);
    assert.equal(ruleOf(answer), "api-unreadable");
  });
}

test("the reader returns the text of a regular file at its size cap and nothing above it", () => {
  const folder = mkdtempSync(join(tmpdir(), "calmer-reader-"));
  writeFileSync(join(folder, "at-cap"), "x".repeat(MAX_BODY_CHARS));
  writeFileSync(join(folder, "over-cap"), "x".repeat(MAX_BODY_CHARS + 1));
  assert.equal(readRegularFile("at-cap", folder).kind, "file");
  assert.deepEqual(readRegularFile("over-cap", folder), { kind: "unreadable" });
});

test("the reader follows a link to a regular file and refuses a link to a folder, a device and a dangling link", () => {
  const folder = mkdtempSync(join(tmpdir(), "calmer-reader-"));
  writeFileSync(join(folder, "real"), QUERY);
  symlinkSync(join(folder, "real"), join(folder, "to-file"));
  symlinkSync(folder, join(folder, "to-folder"));
  symlinkSync("/dev/null", join(folder, "to-device"));
  symlinkSync(join(folder, "nowhere"), join(folder, "dangling"));
  assert.deepEqual(readRegularFile("to-file", folder), { kind: "file", text: QUERY });
  for (const name of ["to-folder", "to-device", "dangling", "missing"]) assert.deepEqual(readRegularFile(name, folder), { kind: "unreadable" }, name);
});

test("the reader resolves a relative path against the folder it is given and keeps an absolute path", () => {
  const here = mkdtempSync(join(tmpdir(), "calmer-reader-"));
  const there = mkdtempSync(join(tmpdir(), "calmer-reader-"));
  writeFileSync(join(here, "a"), "here\n");
  writeFileSync(join(there, "a"), "there\n");
  assert.deepEqual(readRegularFile("a", here), { kind: "file", text: "here\n" });
  assert.deepEqual(readRegularFile(join(there, "a"), here), { kind: "file", text: "there\n" });
});

test("the reader is closed on a path that is not text", () => {
  assert.deepEqual(readRegularFile("", "/"), { kind: "unreadable" });
  assert.deepEqual(readRegularFile(undefined, "/"), { kind: "unreadable" });
  assert.deepEqual(readRegularFile("a\0b", "/"), { kind: "unreadable" });
});
