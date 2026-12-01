import assert from "node:assert/strict";
import { test } from "node:test";
import { NamingError } from "../../plugins/calmer/skills/calmer/scripts/core/naming/errors.mjs";
import { uniqueBranch } from "../../plugins/calmer/skills/calmer/scripts/core/naming/collide.mjs";
import { renderText } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { failure } from "./lib/names.mjs";

test("a branch that exists for another key gets the suffix -2", () => {
  assert.equal(uniqueBranch("fix-login", { key: "ABC-2", existing: new Map([["fix-login", "ABC-1"]]) }), "fix-login-2");
});

test("the same key keeps its name and a free name is unchanged", () => {
  const existing = new Map([["fix-login", "ABC-1"]]);
  assert.equal(uniqueBranch("fix-login", { key: "ABC-1", existing }), "fix-login");
  assert.equal(uniqueBranch("fix-login", { key: "abc-1", existing }), "fix-login");
  assert.equal(uniqueBranch("other", { key: "ABC-2", existing }), "other");
  assert.equal(uniqueBranch("fix-login"), "fix-login");
});

test("an owner that is not known counts as another key", () => {
  assert.equal(uniqueBranch("fix-login", { key: "ABC-1", existing: new Map([["fix-login", null]]) }), "fix-login-2");
  assert.equal(uniqueBranch("fix-login", { existing: new Map([["fix-login", "ABC-1"]]) }), "fix-login-2");
});

test("a taken -2 goes on to -3 and the cap is kept", () => {
  const existing = new Map([["fix-login", "ABC-1"], ["fix-login-2", "ABC-3"]]);
  assert.equal(uniqueBranch("fix-login", { key: "ABC-2", existing }), "fix-login-3");
  const long = "a".repeat(244);
  const capped = uniqueBranch(long, { key: "ABC-2", existing: new Map([[long, "ABC-1"]]) });
  assert.equal(capped, `${"a".repeat(242)}-2`);
  assert.ok(Buffer.byteLength(capped) <= 244);
});

test("when every suffix is taken it says so", () => {
  const existing = new Map([["x", "A-1"], ...Array.from({ length: 98 }, (_, at) => [`x-${at + 2}`, "A-1"])]);
  const error = failure(() => uniqueBranch("x", { key: "A-2", existing }));
  assert.ok(error instanceof NamingError);
  assert.equal(error.code, "no-free-name");
});

test("render text adds the suffix for a branch only", () => {
  const values = { key: "ABC-2", type: "fix", title: "login" };
  const existing = new Map([["fix/ABC-2-login", "ABC-1"]]);
  assert.equal(renderText("branch", undefined, values, { existing }), "fix/ABC-2-login-2");
  assert.equal(renderText("branch", undefined, values, { existing: new Map([["fix/ABC-2-login", "ABC-2"]]) }), "fix/ABC-2-login");
  assert.equal(renderText("title", undefined, values, { existing }), "fix: login");
});
