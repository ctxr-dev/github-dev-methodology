import assert from "node:assert/strict";
import { test } from "node:test";
import { TOKEN_CLASS_LINES, TOKEN_CLOSING, TOKEN_OPENING, TOKEN_RECOMMEND, TOKEN_RECOMMEND_MERGE, mergeIsScoped, tokenClassLine, tokenClassOf, tokenLine } from "../../plugins/calmer/skills/calmer/scripts/core/init/token-line.mjs";

test("C209: the closing line is one recommendation sentence group and never a question", () => {
  const line = tokenLine();
  assert.equal(line, `${TOKEN_OPENING} ${TOKEN_RECOMMEND} ${TOKEN_CLOSING}`);
  assert.ok(!line.includes("\n"));
  assert.ok(!line.includes("?"));
  assert.ok(line.includes("We strongly recommend a separate token for your agent"));
  assert.equal(tokenLine({}), line);
});

test("a scoped merge adds the line that no rule can stop it and asks for a protected default branch", () => {
  const line = tokenLine({ mergeScoped: true });
  assert.equal(line, `${TOKEN_OPENING} ${TOKEN_RECOMMEND_MERGE} ${TOKEN_CLOSING}`);
  assert.ok(line.includes("no rule can stop that merge"));
  assert.ok(line.includes("protect your default branch"));
  assert.ok(!line.includes("\n") && !line.includes("?"));
  assert.notEqual(line, tokenLine());
});

test("a merge counts as scoped only for the answer scoped on a merge key", () => {
  assert.equal(mergeIsScoped({ "permissions.merge": "scoped" }), true);
  assert.equal(mergeIsScoped({ "permissions.auto_merge": "scoped" }), true);
  for (const answers of [{ "permissions.merge": "ask" }, { "permissions.merge": "never" }, { "permissions.push": "scoped" }, {}, undefined, null]) assert.equal(mergeIsScoped(answers), false);
});

test("the token class comes from the prefix only and the token is never printed", () => {
  assert.equal(tokenClassOf("github_pat_11ABCDEF"), "fine");
  for (const prefix of ["ghp_abc", "gho_abc", "ghu_abc", "ghs_abc", "ghr_abc"]) assert.equal(tokenClassOf(prefix), "classic", prefix);
  for (const prefix of ["", "abc", "xghp_", undefined, null, 5]) assert.equal(tokenClassOf(prefix), "unknown", String(prefix));
  for (const prefix of ["github_pat_11ABCDEF", "ghp_SECRETSECRET", "nothing"]) assert.ok(!tokenClassLine(prefix).includes(prefix));
  assert.equal(tokenClassLine("ghp_x"), TOKEN_CLASS_LINES.classic);
});
