import assert from "node:assert/strict";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { archive, run } from "../tools/openspec/archive.mjs";
import {
  addChange, BETA_DELTA, commitAll, git, readText, refusal, setup, T2,
} from "./archive-sandbox.mjs";
import { put } from "./chain-fixtures.mjs";

const NEEDS_ALPHA = { capabilities: ["process/beta"], prefixes: [], wave: 1, needs: ["alpha"] };
const TWO_CHANGES = { alpha: {}, beta: { deltas: { "process/beta": BETA_DELTA } } };
const DEPENDENT_CHANGES = { alpha: {}, beta: { deltas: { "process/beta": BETA_DELTA }, ownership: NEEDS_ALPHA } };

function archiveCalls(openspec) {
  return openspec.calls().filter((call) => call[0] === "archive");
}

test("a failing guard refuses, names the guard and changes nothing", async () => {
  const { root, openspec, options } = setup({
    guards: { failing: { disjoint: ["capability process/alpha has two owners"], ledger: ["unknown ID D999"] } },
  });
  const message = await refusal(archive(options("alpha")));
  assert.match(message, /disjoint: capability process\/alpha has two owners/);
  assert.match(message, /ledger: unknown ID D999/);
  assert.deepEqual(archiveCalls(openspec), []);
  assert.equal(git(root, "status", "--porcelain"), "");
});

test("neither --skip-specs nor --no-validate is ever passed, whatever the outcome", async () => {
  const refused = setup({ guards: { failing: { refs: ["a path is missing"] } } });
  await refusal(archive(refused.options("alpha")));
  const failed = setup({ fake: { validateExit: 1 } });
  await refusal(archive(failed.options("alpha")));
  for (const { openspec } of [refused, failed]) {
    const flat = openspec.calls().flat();
    assert.ok(!flat.includes("--skip-specs") && !flat.includes("--no-validate"), flat.join(" "));
  }
});

test("a missing guard file is a failure, not a pass", async () => {
  const { options } = setup({ guards: { names: ["delta-lint", "disjoint", "refs"] } });
  assert.match(await refusal(archive(options("alpha"))), /ledger: the guard file .*ledger\.mjs is missing/);
});

test("a guard that throws is a failure", async () => {
  const { stubs, options } = setup();
  writeFileSync(join(stubs.dir, "refs.mjs"), "export async function check() { throw new Error(\"boom\"); }\n");
  assert.match(await refusal(archive(options("alpha"))), /refs: the guard threw: boom/);
});

test("a change that is already archived is refused", async () => {
  const { root, options } = setup();
  await archive(options("alpha"));
  commitAll(root);
  assert.match(await refusal(archive(options("alpha"))), /change alpha is already archived/);
});

test("a change with a receipt and no active folder is refused as archived", async () => {
  const { root, options } = setup();
  put(root, "openspec/receipts/alpha.json", "{}\n");
  commitAll(root);
  assert.match(await refusal(archive(options("alpha"))), /change alpha is already archived/);
});

test("a change that does not exist is refused", async () => {
  const { options } = setup();
  assert.match(await refusal(archive(options("nope"))), /change nope is not an active change/);
});

test("a change name that is not kebab-case is refused before anything is read", async () => {
  const { openspec, options } = setup();
  for (const bad of ["../alpha", "Alpha", "a b", "", "alpha/", "-alpha"]) {
    assert.match(await refusal(archive(options(bad))), /change name must be kebab-case/, bad);
  }
  assert.deepEqual(openspec.calls(), []);
});

test("unchecked tasks refuse the archive", async () => {
  const { openspec, options } = setup({ changes: { alpha: { tasks: "- [x] 1.1 done\n- [ ] 1.2 still open\n" } } });
  assert.match(await refusal(archive(options("alpha"))), /tasks: 1 unchecked task in tasks\.md, the first is "1\.2 still open"/);
  assert.deepEqual(archiveCalls(openspec), []);
});

test("every kind of open checkbox counts as unchecked", async () => {
  const open = ["- [ ] a", "  - [ ] nested", "* [ ] star", "+ [ ] plus", "1. [ ] numbered", "2) [ ] paren", "- [~] tilde", "- [] empty"];
  for (const line of open) {
    const { options } = setup({ changes: { alpha: { tasks: `${line}\n` } } });
    assert.match(await refusal(archive(options("alpha"))), /tasks: 1 unchecked task/, line);
  }
});

test("checked tasks, links in a list and a missing tasks.md do not refuse", async () => {
  for (const tasks of ["- [x] a\n- [X] b\n", "- [Doc](./doc.md)\n- [x] a\n", undefined]) {
    const { options } = setup({ changes: { alpha: { tasks } } });
    await archive(options("alpha"));
  }
});

test("a modified tracked file under openspec refuses the archive", async () => {
  const { root, options } = setup();
  put(root, "openspec/changes/alpha/proposal.md", "## Why\n\nedited after the commit\n");
  const message = await refusal(archive(options("alpha")));
  assert.match(message, /tree: openspec\/ has uncommitted changes/);
  assert.match(message, / M openspec\/changes\/alpha\/proposal\.md/);
});

test("an untracked file under openspec refuses the archive", async () => {
  const { root, options } = setup();
  put(root, "openspec/notes/new.md", "untracked\n");
  assert.match(await refusal(archive(options("alpha"))), /\?\? openspec\/notes\/new\.md/);
});

test("a dirty file outside openspec does not refuse", async () => {
  const { root, options } = setup();
  put(root, "README.md", "edited\n");
  put(root, "other/new.txt", "untracked\n");
  await archive(options("alpha"));
});

test("a root that is not a git work tree refuses", async () => {
  const { root, options } = setup();
  rmSync(join(root, ".git"), { recursive: true });
  assert.match(await refusal(archive(options("alpha"))), /tree: git status in .* failed \(exit 128\)/);
});

test("the order check refuses while a change in the needs list is still active", async () => {
  const { root, openspec, options } = setup({ changes: DEPENDENT_CHANGES });
  const message = await refusal(archive(options("beta")));
  assert.match(message, /order: alpha is in the needs list of beta and is still active, archive it first/);
  assert.deepEqual(archiveCalls(openspec), []);
  assert.ok(existsSync(join(root, "openspec/changes/beta")));
});

test("the order check passes once the predecessor is archived", async () => {
  const { root, options } = setup({ changes: DEPENDENT_CHANGES });
  await archive(options("alpha"));
  commitAll(root);
  await archive(options("beta", { now: () => T2 }));
});

test("a missing ownership file refuses because the order cannot be checked", async () => {
  const { root, options } = setup();
  rmSync(join(root, "openspec/ownership/alpha.json"));
  commitAll(root);
  assert.match(await refusal(archive(options("alpha"))), /order: openspec\/ownership\/alpha\.json is missing/);
});

test("an ownership file that is not valid JSON refuses", async () => {
  const { root, options } = setup();
  put(root, "openspec/ownership/alpha.json", "{nope");
  commitAll(root);
  assert.match(await refusal(archive(options("alpha"))), /order: openspec\/ownership\/alpha\.json: not valid JSON/);
});

test("a failing openspec validate refuses and shows the check", async () => {
  const { openspec, options } = setup({ fake: { validateExit: 1 } });
  assert.match(await refusal(archive(options("alpha"))), /validate: openspec validate alpha --strict --type change failed \(exit 1\)/);
  assert.deepEqual(archiveCalls(openspec), []);
});

test("all the failures are reported together", async () => {
  const { options } = setup({
    fake: { validateExit: 1 },
    guards: { failing: { refs: ["a path is missing"] } },
    changes: { alpha: { tasks: "- [ ] open\n" } },
  });
  const message = await refusal(archive(options("alpha")));
  for (const part of [/refs: a path is missing/, /tasks: 1 unchecked/, /validate: openspec validate/]) assert.match(message, part);
});

test("a missing openspec binary refuses and does not throw", async () => {
  const { options } = setup();
  const message = await refusal(archive(options("alpha", { openspecBin: "/nonexistent/openspec" })));
  assert.match(message, /openspec binary is missing or not runnable: \/nonexistent\/openspec/);
});

test("a hand edit of a main spec in the committed tree refuses the next archive", async () => {
  const { root, options } = setup({ changes: TWO_CHANGES });
  await archive(options("alpha"));
  put(root, "openspec/specs/process/alpha/spec.md", `${readText(root, "openspec/specs/process/alpha/spec.md")}\nhand edit\n`);
  commitAll(root);
  const message = await refusal(archive(options("beta", { now: () => T2 })));
  assert.match(message, /receipts: specs\/process\/alpha\/spec\.md: its digest is held by no receipt/);
});

test("a missing receipt of an earlier archive refuses the next archive", async () => {
  const { root, options } = setup({ changes: TWO_CHANGES });
  await archive(options("alpha"));
  rmSync(join(root, "openspec/receipts/alpha.json"));
  commitAll(root);
  assert.match(await refusal(archive(options("beta", { now: () => T2 }))), /receipts: archived change alpha has no receipt/);
});

test("a change archived by hand between two archives breaks the chain and refuses", async () => {
  const { root, options } = setup({ changes: TWO_CHANGES });
  addChange(root, "gamma", { deltas: { "process/gamma": BETA_DELTA.replaceAll("beta", "gamma").replaceAll("Beta", "Gamma") } });
  commitAll(root);
  await archive(options("alpha"));
  commitAll(root);
  put(root, "openspec/specs/process/gamma/spec.md", "# process/gamma Specification\n\n## Requirements\n");
  commitAll(root);
  assert.match(await refusal(archive(options("beta", { now: () => T2 }))), /receipts: specs\/process\/gamma\/spec\.md: its digest is held by no receipt/);
});

test("run prints every failure on stderr and exits 1 on a refusal", async () => {
  const { root, openspec, stubs } = setup({ guards: { failing: { refs: ["a path is missing"] } } });
  const err = [];
  const code = await run(["alpha"], { root, openspecBin: openspec.bin, guardsDir: stubs.dir, stdout: () => {}, stderr: (line) => err.push(line) });
  assert.equal(code, 1);
  assert.deepEqual(err, ["archive refused: alpha", "- refs: a path is missing"]);
});

test("run exits 64 with a usage line when no change is named, more than one is, or a flag is given", async () => {
  for (const args of [[], ["a", "b"], ["--skip-specs"], ["alpha", "--no-validate"]]) {
    const err = [];
    const code = await run(args, { root: ".", stdout: () => {}, stderr: (line) => err.push(line) });
    assert.equal(code, 64, args.join(" "));
    assert.deepEqual(err, ["usage: node tests/tools/openspec/cli.mjs archive <change>"]);
  }
});
