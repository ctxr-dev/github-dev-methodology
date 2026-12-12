import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { payloadOf as ompPayloadOf } from "../../plugins/calmer/omp/calls.js";
import { normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { UNREADABLE_PATH } from "../../plugins/calmer/skills/calmer/scripts/clients/edit-forms.mjs";
import { CALL_PATH_LIMIT, exceedsLimits } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { SESSION_A, allLocks, hookWorld, judgeCall, judgePayload } from "./lib/hook-world.mjs";

const CLIENT_NAMES = Object.freeze(["claude", "codex", "omp"]);
const EDIT_TOOL = Object.freeze({ claude: "Edit", codex: "apply_patch", omp: "edit" });
const ASK = Object.freeze({ claude: "ask", codex: "deny", omp: "ask" });
const BODY = "@@:find\nx\n@@:rep\ny\n";

async function guardedWorld(t) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const account = join(world.env.base, "account");
  mkdirSync(account, { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), `${world.env.home}\n`);
  return { ...world, account, ports: { account } };
}

const ompContext = (world) => ({ cwd: world.worktree, hasUI: true, sessionManager: { getSessionId: () => SESSION_A.id } });
const ompJudge = (world, toolName, input) => judgePayload(world, "omp", ompPayloadOf({ toolName, toolCallId: "call-1", input }, ompContext(world)), world.ports);
const callOf = (world, client, tool, input) => (client === "omp" ? ompJudge(world, tool, input) : judgeCall(world, client, { tool, input }, { ports: world.ports }));
const pathsOf = (input) => normalizeCall(ADAPTERS.omp, { tool_name: "edit", tool_input: input, cwd: "/w" }).paths;
const sourceOf = (world) => join(world.worktree, "src", "a.js");
const shellRcOf = (world) => join(world.account, ".zshenv");
const extensionOf = (world) => join(world.account, ".omp", "agent", "extensions", "e.ts");

const PATCH_BODY = "@@\n-x\n+y\n";
const FORMS = (file, other) => ({
  sloppy: { input: `@@:open ${file}\n${BODY}` },
  "sloppy, quoted": { input: `@@:open "${file}"\n${BODY}` },
  "sloppy, escaped name": { input: `@@:open "${file.replace(".zshenv", "\\u002ezshenv")}"\n${BODY}` },
  "sloppy, @ prefix": { input: `@@:open @${file}\n${BODY}` },
  "sloppy, second file": { input: `@@:open ${other}\n${BODY}@@:open ${file}\n${BODY}` },
  "sloppy, begin line": { input: `@@:begin\n@@:open ${file}\n${BODY}` },
  "sloppy, crlf": { input: `@@:open ${file}\r\n@@:find\r\nx\r\n@@:rep\r\ny\r\n` },
  "sloppy, open in the body": { input: `@@:open ${other}\n@@:find\nx\n@@:open ${file}\n@@:rep\ny\n` },
  magic: { input: `# ${file}\nChange x to y\n` },
  "magic, second file": { input: `# ${other}\nChange x to y\n# ${file}\nChange q to z\n` },
  "magic, decoy open line": { input: `@@:open ${other}\n# ${file}\nChange x to y\n` },
  "patch, rename": { path: other, edits: [{ op: "update", rename: file, diff: PATCH_BODY }] },
  "patch, path": { path: file, edits: [{ op: "update", diff: PATCH_BODY }] },
  "patch, delete": { path: file, edits: [{ op: "delete" }] },
  "replace, @ prefix": { path: `@${file}`, old_string: "a", new_string: "b" },
  replace: { path: file, old_string: "a", new_string: "b" },
  "apply_patch, update": { input: `*** Begin Patch\n*** Update File: ${file}\n${PATCH_BODY}*** End Patch\n` },
  "apply_patch, move": { input: `*** Begin Patch\n*** Update File: ${other}\n*** Move to: ${file}\n${PATCH_BODY}*** End Patch\n` },
  hashline: { input: `[${file}#1A2B]\nPUT 1.=1:\n+x` },
  "hashline, move": { input: `[${other}#1A2B]\nMV ${file}\n` },
  "sloppy, bracket header": { input: `@@:open [${file}#1A2B]\n${BODY}` },
  "sloppy, leading colon": { input: `@@:open :${file}\n${BODY}` },
  "sloppy, file url": { input: `@@:open file://${file}\n${BODY}` },
  "sloppy, trailing no-break space": { input: `@@:open ${file}\u00a0\n${BODY}` },
  "sloppy, trailing ideographic space": { input: `@@:open ${file}\u3000\n${BODY}` },
  "sloppy, at sign and colon": { input: `@@:open @:${file}\n${BODY}` },
  "sloppy, quoted bracket header": { input: `@@:open "[${file}#1A2B]"\n${BODY}` },
  "magic, bracket header": { input: `# [${file}#1A2B]\nChange x to y\n` },
  "magic, leading colon": { input: `# :${file}\nChange x to y\n` },
  "magic, file url": { input: `# file://${file}\nChange x to y\n` },
  "magic, trailing no-break space": { input: `# ${file}\u00a0\nChange x to y\n` },
  "magic, at sign": { input: `# @${file}\nChange x to y\n` },
  "replace, trailing no-break space": { path: `${file}\u00a0`, old_string: "a", new_string: "b" },
  "replace, file url": { path: `file://${file}`, old_string: "a", new_string: "b" },
});

const CORPUS = Object.freeze([
  ["sloppy", { input: `@@:open /tmp/a\n${BODY}` }, ["/tmp/a"]],
  ["sloppy, leading blank line", { input: `\n@@:open /tmp/a\n${BODY}` }, ["/tmp/a"]],
  ["sloppy, crlf", { input: "@@:open /tmp/a\r\n@@:find\r\nx\r\n@@:rep\r\ny\r\n" }, ["/tmp/a"]],
  ["sloppy, quoted", { input: `@@:open "/tmp/a b"\n${BODY}` }, ["/tmp/a b"]],
  ["sloppy, json escape", { input: `@@:open "/tmp/\\u002ezshenv"\n${BODY}` }, ["/tmp/.zshenv"]],
  ["sloppy, tilde", { input: `@@:open ~/a\n${BODY}` }, ["~/a"]],
  ["sloppy, @ prefix", { input: `@@:open @/tmp/a\n${BODY}` }, ["/tmp/a"]],
  ["sloppy, two files", { input: `@@:open /tmp/a\n${BODY}@@:open /tmp/b\n${BODY}` }, ["/tmp/a", "/tmp/b"]],
  ["sloppy, end then open", { input: "@@:open /tmp/a\n@@:end\n@@:open /tmp/b\n" }, ["/tmp/a", "/tmp/b"]],
  ["sloppy, open without a body", { input: "@@:open /tmp/a\n" }, ["/tmp/a"]],
  ["magic", { input: "# /tmp/a.txt\nChange x to y\n# /tmp/b.txt\nChange q to z" }, ["/tmp/a.txt", "/tmp/b.txt"]],
  ["patch, rename", { path: "/tmp/a", edits: [{ op: "update", rename: "/tmp/r", diff: PATCH_BODY }] }, ["/tmp/a", "/tmp/r"]],
  ["patch, two edits", { path: "/tmp/a", edits: [{ op: "create", diff: "+x" }, { op: "update", rename: "/tmp/z" }] }, ["/tmp/a", "/tmp/z"]],
  ["replace", { path: "/tmp/a", old_string: "x", new_string: "y" }, ["/tmp/a"]],
  ["apply_patch", { input: `*** Begin Patch\n*** Update File: /tmp/a.txt\n*** Move to: /tmp/c.txt\n${PATCH_BODY}*** Add File: /tmp/b.txt\n+z\n*** Delete File: /tmp/d.txt\n*** End Patch\n` }, ["/tmp/a.txt", "/tmp/c.txt", "/tmp/b.txt", "/tmp/d.txt"]],
  ["hashline", { input: "[/tmp/a.txt#AB12]\nPUT 1.=1:\n+x\n[/tmp/b.txt#AB12]\nMV /tmp/c.txt\n" }, ["/tmp/a.txt", "/tmp/b.txt", "/tmp/c.txt"]],
]);

const UNNORMALISABLE = Object.freeze([
  ["sloppy, file url of a host", { input: `@@:open file://remote-host/etc/a\n${BODY}` }],
  ["sloppy, file url with a broken escape", { input: `@@:open file:///tmp/%zz\n${BODY}` }],
  ["magic, file url of a host", { input: "# file://remote-host/etc/a\nChange x to y\n" }],
  ["magic, file url with a broken escape", { input: "# file:///tmp/%zz\nChange x to y\n" }],
  ["replace, file url of a host", { path: "file://remote-host/etc/a", old_string: "a", new_string: "b" }],
]);

const SPELLED = Object.freeze([
  ["bracket header", { input: "@@:open [/tmp/a#1A2B]\n" }, "/tmp/a"],
  ["lowercase bracket header", { input: "# [/tmp/a#1a2b]\nChange x to y\n" }, "/tmp/a"],
  ["leading colon", { input: "@@:open :/tmp/a\n" }, "/tmp/a"],
  ["leading colon of a home path", { input: "# :~/a\nChange x to y\n" }, "~/a"],
  ["file url", { input: "@@:open file:///tmp/a\n" }, "/tmp/a"],
  ["file url with an escape", { input: "# file:///tmp/a%20b\nChange x to y\n" }, "/tmp/a b"],
  ["trailing no-break space", { input: "@@:open /tmp/a\u00a0\n" }, "/tmp/a"],
  ["trailing figure space", { input: "# /tmp/a\u2007\nChange x to y\n" }, "/tmp/a"],
  ["no-break space inside a name", { input: "@@:open /tmp/a\u00a0b\n" }, "/tmp/a b"],
  ["backslash escaped space", { input: "@@:open /tmp/a\\ b\n" }, "/tmp/a b"],
  ["backslash escaped bracket", { input: "# /tmp/a\\[1\\]\nChange x to y\n" }, "/tmp/a[1]"],
  ["bracket header of an at sign path", { input: "@@:open [@/tmp/a#1A2B]\n" }, "/tmp/a"],
  ["no-break space in a bracket header", { input: "@@:open [/tmp/a\u00a0b#1A2B]\n" }, "/tmp/a b"],
]);

test("the files of an OMP edit are listed in each of the six edit forms, as OMP reads them", () => {
  for (const [name, input, expected] of CORPUS) {
    const paths = pathsOf(input);
    for (const path of expected) assert.ok(paths.includes(path), `${name}: ${path} is not in ${JSON.stringify(paths)}`);
  }
});

test("each spelling that OMP resolves to a file is listed as that file, in the sloppy and the magic form", () => {
  for (const [name, input, expected] of SPELLED) {
    const paths = pathsOf(input);
    assert.ok(paths.includes(expected), `${name}: ${expected} is not in ${JSON.stringify(paths)}`);
  }
});

test("a spelling that cannot be turned into a file name is listed as an unreadable path, so the call is asked about", async (t) => {
  const world = await guardedWorld(t);
  for (const [name, input] of UNNORMALISABLE) {
    assert.deepEqual(pathsOf(input).filter((path) => path === UNREADABLE_PATH), [UNREADABLE_PATH], name);
    assert.equal((await ompJudge(world, "edit", input)).d, "ask", name);
  }
  const noName = { input: `@@:open \n${BODY}` };
  assert.deepEqual(pathsOf(noName), [UNREADABLE_PATH]);
  assert.equal((await ompJudge(world, "edit", noName)).d, "ask");
});

test("an OMP edit that names a protected file in any edit form is asked about, and so is a write that starts with an at sign", async (t) => {
  const world = await guardedWorld(t);
  for (const file of [shellRcOf(world), extensionOf(world), join(world.worktree, ".git", "hooks", "pre-push")]) {
    for (const [name, input] of Object.entries(FORMS(file, sourceOf(world)))) {
      const answer = await ompJudge(world, "edit", input);
      assert.equal(answer.d, "ask", `${name}: ${file}`);
    }
    assert.equal((await ompJudge(world, "write", { path: `@${file}`, content: "x" })).d, "ask", `write with an at sign: ${file}`);
  }
});

test("an edit that names no file that can be read is asked about on every client, and the same holds for a payload of no known form", async (t) => {
  const world = await guardedWorld(t);
  for (const client of CLIENT_NAMES) {
    assert.equal((await callOf(world, client, EDIT_TOOL[client], {})).d, ASK[client], `${client}: no fields`);
  }
  for (const input of [{ input: 5 }, { input: "" }, { input: "nothing in this text names a file" }, { input: ["@@:open /tmp/a"] }, { path: 5 }, { edits: "x" }]) {
    assert.equal((await ompJudge(world, "edit", input)).d, "ask", JSON.stringify(input));
  }
  assert.equal((await ompJudge(world, "write", {})).d, "ask", "write with no path");
});

test("an OMP edit of an ordinary file is allowed in each edit form", async (t) => {
  const world = await guardedWorld(t);
  const plain = sourceOf(world);
  for (const [name, input] of Object.entries(FORMS(plain, join(world.worktree, "src", "b.js")))) {
    assert.deepEqual(await ompJudge(world, "edit", input), { d: "allow" }, name);
  }
});

test("a hashline edit that carries path and paths next to its sections counts each file once toward the file cap", () => {
  const sections = (count) => Array.from({ length: count }, (_, index) => `/w/f${index}.txt`);
  const eventOf = (files) => ({ input: files.map((file) => `[${file}#AB12]\nPUT 1.=1:\n+x`).join("\n"), path: files[0], paths: files });
  const callOf300 = normalizeCall(ADAPTERS.omp, { tool_name: "edit", tool_input: eventOf(sections(300)), cwd: "/w" });
  assert.equal(callOf300.paths.length, 300);
  assert.equal(exceedsLimits(callOf300), false);
  for (const [count, over] of [[CALL_PATH_LIMIT, false], [CALL_PATH_LIMIT + 1, true]]) {
    const call = normalizeCall(ADAPTERS.omp, { tool_name: "edit", tool_input: eventOf(sections(count)), cwd: "/w" });
    assert.equal(exceedsLimits(call), over, `${count} files`);
  }
  const repeated = normalizeCall(ADAPTERS.omp, { tool_name: "edit", tool_input: { input: Array.from({ length: 600 }, () => "[/w/same.txt#AB12]\nPUT 1.=1:\n+x").join("\n") }, cwd: "/w" });
  assert.deepEqual(repeated.paths, ["/w/same.txt"]);
});
