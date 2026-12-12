import assert from "node:assert/strict";
import { test } from "node:test";
import { blankBodies, bodyForms, readBody } from "../../plugins/calmer/skills/calmer/scripts/core/authority/heredoc-body.mjs";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { bodySubstitutions, matchClose } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan.mjs";
import { tokenize } from "../../plugins/calmer/skills/calmer/scripts/core/authority/tokenize.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const TICK = "`";
const doc = (over = {}) => ({ delimiter: "EOF", strip: false, quoted: false, ...over });
const kindsOf = (text) => lex(text).heredocs[0].subs.map((sub) => sub.kind);

test("an unquoted body joins a continued line before it compares the line with the delimiter", () => {
  const text = "a\nEO\\\nF\nrest";
  const read = readBody(text, 0, doc());
  assert.deepEqual([read.found, read.lines, read.bodyEnd, read.end, read.next], [true, ["a"], 2, 7, 8]);
});

test("a quoted body takes no continuation, so a split delimiter does not end it", () => {
  const text = "a\nEO\\\nF\nrest";
  const read = readBody(text, 0, doc({ quoted: true }));
  assert.deepEqual([read.found, read.lines, read.bodyEnd], [false, ["a", "EO\\", "F", "rest"], text.length]);
});

test("a tab-stripping body ignores leading tabs on the delimiter line and a plain body does not", () => {
  const text = "\tx\n\tEOF\n";
  assert.deepEqual([readBody(text, 0, doc({ strip: true })).found, readBody(text, 0, doc({ strip: true })).lines], [true, ["\tx"]]);
  assert.equal(readBody(text, 0, doc()).found, false);
});

test("a body without its delimiter runs to the end of the text", () => {
  const read = readBody("x\ny", 0, doc());
  assert.deepEqual([read.found, read.lines, read.bodyEnd, read.end], [false, ["x", "y"], 3, 3]);
});

test("every substitution kind in an unquoted body is recorded and none in a quoted one", () => {
  assert.deepEqual(kindsOf(`cat <<EOF\n$(date) ${TICK}id${TICK} $((1+2))\nEOF\n`), ["$(", "`", "arith"]);
  for (const open of ["<<'EOF'", '<<"EOF"', "<<\\EOF", '<<E"O"F', "<<E\\OF", "<<$'EOF'", '<<$"EOF"']) {
    assert.deepEqual(kindsOf(`cat ${open}\n$(date) ${TICK}id${TICK}\nEOF\n`), [], open);
  }
});

test("a single quote in a body is a plain character, so it hides no substitution", () => {
  assert.deepEqual(lex("cat <<EOF\nit's $(git push) don't\nEOF\n").heredocs[0].subs, [{ kind: "$(", text: "git push" }]);
  assert.deepEqual(bodySubstitutions("'$(a)'"), [{ kind: "$(", text: "a" }]);
});

test("an escaped dollar stays literal and an escaped backslash leaves the dollar live", () => {
  assert.deepEqual(kindsOf("cat <<EOF\n\\$(date)\nEOF\n"), []);
  assert.deepEqual(kindsOf("cat <<EOF\n\\\\$(date)\nEOF\n"), ["$("]);
});

test("a substitution in the default of a parameter expansion is found", () => {
  assert.deepEqual(lex("cat <<EOF\n${x:-$(git push)}\nEOF\n").heredocs[0].subs, [{ kind: "$(", text: "git push" }]);
});

test("a body that never ends still records its substitutions", () => {
  const found = lex("cat <<EOF\n$(git push)\n").heredocs[0];
  assert.deepEqual([found.closed, found.subs.length], [false, 1]);
});

test("a continued delimiter line ends the body and the command after it is read", () => {
  const lexed = lex("cat <<EOF\nEO\\\nF\nls");
  const found = lexed.heredocs[0];
  assert.deepEqual([found.closed, found.body, found.end], [true, "", 15]);
  assert.equal(lexed.tokens.at(-1).value, "ls");
});

test("a substitution in an unquoted body becomes a unit and one in a quoted body does not", () => {
  const live = unwrap("cat <<EOF\n$(git push origin x)\nEOF");
  assert.deepEqual(live.units.map((unit) => unit.via), ["call", "$("]);
  assert.equal(live.units.at(-1).text, "git push origin x");
  assert.equal(unwrap("cat <<'EOF'\n$(git push origin x)\nEOF").units.length, 1);
});

test("a substitution in the body of a heredoc that sits inside a substitution is judged too", () => {
  const nested = unwrap("echo $(cat <<EOF\n$(git push origin x)\nEOF\n)");
  assert.deepEqual(nested.units.map((unit) => unit.via), ["call", "$(", "$("]);
});

test("the literal text of a body is blanked and a live body leaves its substitution forms", () => {
  const call = tokenize("cat <<EOF\n$(date); echo\nEOF\nls");
  assert.deepEqual(bodyForms(call.heredocs), ["$("]);
  assert.equal(blankBodies(call.blanked, call.heredocs).includes(";"), false);
  assert.equal(blankBodies(call.blanked, call.heredocs).trim().endsWith("ls"), true);
  assert.deepEqual(bodyForms(tokenize("cat <<'EOF'\n$(date)\nEOF").heredocs), []);
  assert.deepEqual(bodyForms(tokenize(`cat <<EOF\n${TICK}date${TICK} $(date)\nEOF`).heredocs).sort(), ["$(", "`"]);
});

test("a continued delimiter line is blanked with the body", () => {
  const call = tokenize("cat <<EOF\nx;y\nEO\\\nF\nls");
  const blanked = blankBodies(call.blanked, call.heredocs);
  assert.deepEqual([blanked.includes(";"), blanked.includes("EO\\"), blanked.trim().endsWith("ls")], [false, false, true]);
});

test("a heredoc inside a substitution is closed by a continued or dollar-quoted delimiter", () => {
  for (const text of ["$(cat <<EOF\nEO\\\nF\n)", "$(cat <<$'EOF'\nx'y\nEOF\n)", "$(cat <<\"EOF\"\nx'y\nEOF\n)"]) {
    assert.equal(matchClose(text, 2, "(", ")"), text.length - 1, text);
  }
});

test("a substitution inside a parameter expansion of a word is recorded as a unit of its own", () => {
  assert.deepEqual(lex("echo ${x:-$(git push)}").tokens[1].subs, [{ kind: "$(", text: "git push" }]);
});
