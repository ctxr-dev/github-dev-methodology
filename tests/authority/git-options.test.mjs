import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OPTIONS_PATH, PINNED_GIT, VERBS, deriveTable, generate, installedVersion, mergeVerb, parseHelper, parseUsage, renderTable } from "../tools/gen/git-options.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const USAGE = [
  "usage: git demo [<options>]",
  "",
  "    -v, --[no-]verbose    be more verbose",
  "    --[no-]repo <repository>",
  "                          repository",
  "    -d, --[no-]delete     delete refs",
  "    --[no-]force-with-lease[=<refname>:<expect>]",
  "                          require old value of ref to be at this value",
  "    --[no-]recurse-submodules (check|on-demand|no)",
  "                          control recursive pushing of submodules",
  "    -S, --[no-]gpg-sign[=<key-id>]",
  "                          sign",
  "    --no-verify           bypass pre-push hook",
  "    -o, --[no-]push-option <server-specific>",
  "    -n                    dry run",
].join("\n");

const HELPER = "--verbose --repo= --delete --force-with-lease --recurse-submodules= --gpg-sign --no-verify --push-option= --hidden= -- --no-verbose --no-repo --no-delete --no-force-with-lease --no-recurse-submodules --no-gpg-sign --no-push-option --no-hidden";

const committed = () => JSON.parse(readFileSync(join(REPO_ROOT, OPTIONS_PATH), "utf8"));
const optionOf = (table, verb, long) => table.verbs[verb].options.find((option) => option.long === long);

test("the usage text gives the three value kinds, the short letter and the negation", () => {
  const found = new Map(parseUsage(USAGE).map((option) => [option.long ?? `-${option.short}`, option]));
  assert.deepEqual(found.get("verbose"), { long: "verbose", short: "v", value: "none", negatable: true });
  assert.deepEqual(found.get("repo"), { long: "repo", short: null, value: "required", negatable: true });
  assert.equal(found.get("force-with-lease").value, "optional");
  assert.equal(found.get("recurse-submodules").value, "required");
  assert.deepEqual(found.get("gpg-sign"), { long: "gpg-sign", short: "S", value: "optional", negatable: true });
  assert.deepEqual(found.get("no-verify"), { long: "no-verify", short: null, value: "none", negatable: false });
  assert.deepEqual(found.get("push-option"), { long: "push-option", short: "o", value: "required", negatable: true });
  assert.deepEqual(found.get("-n"), { long: null, short: "n", value: "none", negatable: false });
});

test("the helper text gives the required values and the negations, hidden options included", () => {
  const found = new Map(parseHelper(HELPER).map((option) => [option.long, option]));
  assert.deepEqual(found.get("repo"), { long: "repo", required: true, negatable: true });
  assert.deepEqual(found.get("no-verify"), { long: "no-verify", required: false, negatable: false });
  assert.deepEqual(found.get("hidden"), { long: "hidden", required: true, negatable: true });
});

test("the merge keeps a hidden option, lets an alias inherit its kind and keeps a short-only option", () => {
  const merged = mergeVerb(parseUsage("    -n    dry run\n    --contains <commit>   contains"), parseHelper("--contains= --with --hidden --"), { with: "contains" });
  assert.deepEqual(merged.map((option) => option.long ?? `-${option.short}`), ["contains", "hidden", "with", "-n"]);
  assert.equal(merged.find((option) => option.long === "with").value, "required");
  assert.equal(merged.find((option) => option.long === "hidden").value, "none");
});

test("the table is derived from the text only and never from an exit code", () => {
  const table = deriveTable((args) => (args[1] === "-h" ? USAGE : HELPER), "9.9.9");
  assert.equal(table.git, "9.9.9");
  assert.deepEqual(Object.keys(table.verbs), [...VERBS]);
  for (const verb of VERBS) {
    assert.equal(optionOf(table, verb, "hidden").value, "required");
    assert.equal(optionOf(table, verb, "gpg-sign").short, "S");
    assert.equal(optionOf(table, verb, "verbose").negatable, true);
  }
  assert.deepEqual(JSON.parse(renderTable(table)), table);
});

test("the committed table records the pinned git and every verb, and no verb repeats an option", () => {
  const table = committed();
  assert.equal(table.v, 1);
  assert.equal(table.git, PINNED_GIT);
  assert.deepEqual(Object.keys(table.verbs), [...VERBS]);
  for (const [verb, entry] of Object.entries(table.verbs)) {
    const names = entry.options.map((option) => option.long ?? `-${option.short}`);
    assert.equal(new Set(names).size, names.length, `${verb} repeats an option`);
  }
});

test("the committed table holds the forbidden options and the abbreviations that wave 0 measured", () => {
  const table = committed();
  assert.deepEqual(optionOf(table, "push", "force"), { long: "force", short: "f", value: "none", negatable: true });
  assert.equal(optionOf(table, "push", "force-with-lease").value, "optional");
  assert.equal(optionOf(table, "commit", "no-verify").short, "n");
  assert.equal(optionOf(table, "commit", "message").value, "required");
  assert.ok(optionOf(table, "push", "delete") && optionOf(table, "push", "exec"));
  assert.ok(optionOf(table, "merge", "abort") && optionOf(table, "branch", "move"));
  assert.ok(table.verbs.am.options.some((option) => option.short === "n"));
});

test("the generator reproduces the committed table with the pinned git and otherwise returns it unchanged", { skip: installedVersion() === PINNED_GIT ? false : `git ${PINNED_GIT} is not installed` }, async () => {
  const produced = await generate(REPO_ROOT);
  assert.equal(produced.get(OPTIONS_PATH), readFileSync(join(REPO_ROOT, OPTIONS_PATH), "utf8"));
});
