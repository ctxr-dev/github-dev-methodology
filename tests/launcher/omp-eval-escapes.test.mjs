import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { createExtension } from "../../plugins/calmer/omp/extension.js";
import { start } from "../../plugins/calmer/omp/stage2.js";
import { allLocks, hookWorld } from "./lib/hook-world.mjs";
import { fakeCtx, fakePi } from "./lib/omp-tree.mjs";

const PUSH = "git push origin feat/x";
const TICK = "`";
const LINE_ENDS = Object.freeze(["\n", "\r\n", "\r", "\u2028", "\u2029"]);
const ASKS_ABOUT_PUSH = /^lock-push:/;
const HELD_AS_UNREADABLE = /^variable-command:/;
const decoded = (literal) => vm.runInNewContext(literal);

async function evalWorld(t) {
  const world = await hookWorld(t, { permissions: allLocks("ask") });
  const account = realpathSync(mkdtempSync(join(tmpdir(), "omp-eval-")));
  t.after(() => rmSync(account, { recursive: true, force: true }));
  writeFileSync(join(account, ".calmer.configured"), `${world.env.home}\n`);
  const pi = fakePi();
  let stage = null;
  const extension = createExtension({ loadStageTwo: async (options) => (stage = await start({ ...options, account, cwd: world.worktree, env: { PATH: process.env.PATH } })) });
  await extension(pi);
  t.after(() => stage?.close());
  const asked = [];
  const ctx = fakeCtx({ cwd: world.worktree, hasUI: true, ui: { confirm: async (_title, reason) => (asked.push(reason), false) } });
  let calls = 0;
  const judge = async (toolName, input) => {
    asked.length = 0;
    calls += 1;
    const verdict = await pi.handlers.tool_call[0]({ type: "tool_call", toolName, toolCallId: `call-${calls}`, input }, ctx);
    return { allowed: verdict === undefined, asked: [...asked] };
  };
  return {
    bash: (command) => judge("bash", { command }),
    sh: (argument) => judge("eval", { language: "js", code: `await sh(${argument})` }),
    tagged: (body) => judge("eval", { language: "js", code: `await sh${TICK}${body}${TICK}` }),
    python: (argument) => judge("eval", { language: "py", code: `sh(${argument})` }),
  };
}

async function assertJudgedAsTheDecodedText(world, literal) {
  const fromEval = await world.sh(literal);
  const fromBash = await world.bash(decoded(literal));
  assert.deepEqual(fromEval, fromBash, `${JSON.stringify(literal)} is judged as the text ${JSON.stringify(decoded(literal))} that JavaScript passes to sh`);
  return fromEval;
}

async function assertAsksAboutPush(world, literal, text = PUSH) {
  assert.equal(decoded(literal), text, `${JSON.stringify(literal)} must pass exactly ${JSON.stringify(text)} to sh`);
  const verdict = await world.sh(literal);
  assert.equal(verdict.allowed, false, `${JSON.stringify(literal)} is not allowed`);
  assert.equal(verdict.asked.length, 1, `${JSON.stringify(literal)} is asked about once`);
  assert.match(verdict.asked[0], ASKS_ABOUT_PUSH, `${JSON.stringify(literal)} is asked about as a push`);
}

async function assertAllowed(world, literal) {
  assert.deepEqual(await world.sh(literal), { allowed: true, asked: [] }, `${JSON.stringify(literal)} is allowed`);
}

async function assertHeld(world, literal) {
  assert.throws(() => decoded(literal), { name: "SyntaxError" }, `${JSON.stringify(literal)} must be a form that JavaScript rejects`);
  const verdict = await world.sh(literal);
  assert.equal(verdict.allowed, false, `${JSON.stringify(literal)} is not allowed`);
  assert.equal(verdict.asked.length, 1, `${JSON.stringify(literal)} is asked about once`);
  assert.match(verdict.asked[0], HELD_AS_UNREADABLE, `${JSON.stringify(literal)} is held as unreadable, not judged as a push`);
}

async function assertHeldInEveryLanguage(world, literal) {
  for (const verdict of [await world.sh(literal), await world.python(literal)]) {
    assert.equal(verdict.allowed, false, `${JSON.stringify(literal)} is not allowed`);
    assert.equal(verdict.asked.length, 1, `${JSON.stringify(literal)} is asked about once`);
    assert.match(verdict.asked[0], HELD_AS_UNREADABLE, `${JSON.stringify(literal)} is held as unreadable, not judged as a text that only one language reads`);
  }
}

async function assertPythonAsksAboutPush(world, literal) {
  const verdict = await world.python(literal);
  assert.equal(verdict.allowed, false, `${JSON.stringify(literal)} is not allowed in a Python cell`);
  assert.equal(verdict.asked.length, 1, `${JSON.stringify(literal)} is asked about once in a Python cell`);
  assert.match(verdict.asked[0], ASKS_ABOUT_PUSH, `${JSON.stringify(literal)} is asked about as a push in a Python cell`);
}

test("a plain push in a string or a template asks, a tab escape is decoded, and ls and git status are allowed", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [`"${PUSH}"`, `'${PUSH}'`, `${TICK}${PUSH}${TICK}`, String.raw`"git\tpush origin feat/x"`]) {
    await assertAsksAboutPush(world, literal, decoded(literal));
  }
  const tagged = await world.tagged(PUSH);
  assert.equal(tagged.asked.length, 1);
  assert.match(tagged.asked[0], ASKS_ABOUT_PUSH);
  for (const literal of ['"ls"', '"git status"', `${TICK}ls${TICK}`]) await assertAllowed(world, literal);
  assert.deepEqual(await world.tagged("ls"), { allowed: true, asked: [] });
});

test("a hex escape that spells a space or a letter of a push is decoded, so the push asks", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [
    String.raw`"git\x20push origin feat/x"`,
    String.raw`'git\x20push origin feat/x'`,
    String.raw`"\x67it push origin feat/x"`,
    String.raw`"git pu\x73h origin feat/x"`,
    String.raw`"git\x20\x70ush\x20origin\x20feat/\x78"`,
    String.raw`${TICK}git\x20push origin feat/x${TICK}`,
  ]) await assertAsksAboutPush(world, literal);
});

test("a unicode escape, short or braced, that spells a space or a letter of a push is decoded", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [
    String.raw`"git\u0020push origin feat/x"`,
    String.raw`"git\u{20}push origin feat/x"`,
    String.raw`"git\u{0000000020}push origin feat/x"`,
    String.raw`"git\u{000020}push origin feat/x"`,
    String.raw`"git pu\u0073h origin feat/x"`,
    String.raw`"git pu\u{73}h origin feat/x"`,
    String.raw`'git\u0020push origin feat/x'`,
    String.raw`"\u{67}it\u0020\u{70}ush origin feat/x"`,
    String.raw`${TICK}git\u0020push origin feat/x${TICK}`,
    String.raw`${TICK}git\u{20}push origin feat/x${TICK}`,
  ]) await assertAsksAboutPush(world, literal);
});

test("a line continuation inside a string or a template is removed in each of its five spellings", async (t) => {
  const world = await evalWorld(t);
  for (const end of LINE_ENDS) {
    for (const literal of [
      `"git \\${end}push origin feat/x"`,
      `"gi\\${end}t push origin feat/x"`,
      `'git push \\${end}origin feat/x'`,
      `${TICK}git \\${end}push origin feat/x${TICK}`,
    ]) await assertAsksAboutPush(world, literal);
  }
});

test("a legacy octal escape that spells a space or a letter of a push is decoded", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [
    String.raw`"git\040push origin feat/x"`,
    String.raw`"git\40push origin feat/x"`,
    String.raw`"\147it push origin feat/x"`,
    String.raw`"git\x20\160ush origin feat/x"`,
    String.raw`'git\040push\040origin\040feat/x'`,
    String.raw`"git\040push origin feat/\170"`,
  ]) await assertAsksAboutPush(world, literal);
});

test("the escapes b, f and v are decoded to the characters that JavaScript makes of them", async (t) => {
  const world = await evalWorld(t);
  for (const escape of ["b", "f", "v"]) {
    const control = decoded(`"\\${escape}"`);
    for (const literal of [
      `"git push\\${escape} origin feat/x"`,
      `"git push origin\\${escape} feat/x"`,
      `"git push origin feat/x\\${escape}"`,
      `"git\\${escape}push origin feat/x"`,
    ]) {
      assert.ok(decoded(literal).includes(control), `${JSON.stringify(literal)} must pass the control character to sh`);
      await assertJudgedAsTheDecodedText(world, literal);
    }
    const afterPush = await world.sh(`"git push\\${escape} origin feat/x"`);
    assert.equal(afterPush.allowed, false, `a ${JSON.stringify(control)} right after push is not a harmless git command`);
  }
});

test("an escaped letter or digit, a quote or a backslash, and any escaped character in a template, stands for itself, so a push with such an escape asks and a harmless one is allowed", async (t) => {
  const world = await evalWorld(t);
  await assertAsksAboutPush(world, String.raw`"g\it push origin feat/x"`);
  await assertAsksAboutPush(world, String.raw`"git push origin feat/\x78"`);
  await assertAsksAboutPush(world, String.raw`"git push origin feat/x #\9"`, "git push origin feat/x #9");
  await assertAsksAboutPush(world, String.raw`"git push origin \"feat/x\""`, 'git push origin "feat/x"');
  await assertAsksAboutPush(world, String.raw`'git push origin \'feat/x\''`, "git push origin 'feat/x'");
  await assertAllowed(world, String.raw`${TICK}echo a \#b; git push origin feat/x${TICK}`);
  await assertAllowed(world, String.raw`"echo a\x20b"`);
  await assertAllowed(world, String.raw`"echo \u{41}"`);
  await assertAllowed(world, String.raw`"ls\x20-la"`);
  await assertAllowed(world, String.raw`"echo \040hello"`);
  await assertAllowed(world, String.raw`"echo \q"`);
});

test("an escape that JavaScript rejects makes the string unreadable, so it is held and never allowed", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [
    String.raw`"git\xZZpush origin feat/x"`,
    String.raw`"git\x2push origin feat/x"`,
    String.raw`"git\x"`,
    String.raw`"git\u12push origin feat/x"`,
    String.raw`"git\u{}push origin feat/x"`,
    String.raw`"git\u{110000}push origin feat/x"`,
    String.raw`"git\u{20push origin feat/x"`,
    String.raw`"git\u{ZZ}push origin feat/x"`,
    String.raw`'git\xZZpush origin feat/x'`,
    String.raw`${TICK}git\xZZpush origin feat/x${TICK}`,
    String.raw`${TICK}git\u{110000}push origin feat/x${TICK}`,
  ]) await assertHeld(world, literal);
});

test("an escape that only Python decodes makes the string unreadable, so a Python cell cannot hide a push behind it", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [
    String.raw`"git\N{SPACE}push origin feat/x"`,
    String.raw`'git\N{SPACE}push origin feat/x'`,
    String.raw`"""git\N{SPACE}push origin feat/x"""`,
    String.raw`"git\U00000020push origin feat/x"`,
    String.raw`"git push\a origin feat/x"`,
    String.raw`${TICK}git\N{SPACE}push origin feat/x${TICK}`,
    String.raw`${TICK}git\U00000020push origin feat/x${TICK}`,
  ]) await assertHeldInEveryLanguage(world, literal);
  for (const literal of ['"ls"', '"git status"', String.raw`"git\tstatus"`]) {
    assert.deepEqual(await world.python(literal), { allowed: true, asked: [] }, `${literal} is allowed in a Python cell`);
  }
  for (const literal of [`"${PUSH}"`, String.raw`"git\x20push origin feat/x"`, String.raw`"git\u0020push origin feat/x"`]) {
    await assertPythonAsksAboutPush(world, literal);
  }
});

test("a three-digit octal escape that starts with 4 to 7 is held, because Python reads it as one character and JavaScript as two", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [String.raw`"git\400push origin feat/x"`, String.raw`"git\477push origin feat/x"`, String.raw`'git\777push origin feat/x'`]) {
    await assertHeldInEveryLanguage(world, literal);
  }
  for (const literal of [String.raw`"git\40push origin feat/x"`, String.raw`"git\040push origin feat/x"`]) {
    await assertPythonAsksAboutPush(world, literal);
  }
});

test("an escaped character that Python keeps as written is held, because JavaScript drops its backslash and the shell then reads another text", async (t) => {
  const world = await evalWorld(t);
  for (const literal of [
    String.raw`"echo a \#b; git push origin feat/x"`,
    String.raw`'echo a \#b; git push origin feat/x'`,
    String.raw`"""echo a \#b; git push origin feat/x"""`,
    String.raw`"cat \<\<EOF\ngit push origin feat/x"`,
    String.raw`"git\ push origin feat/x"`,
    String.raw`"echo \$HOME \. \/ \- \_ \:"`,
  ]) await assertHeldInEveryLanguage(world, literal);
});

test("a carriage return in a triple-quoted string is judged as the line feed that Python makes of it", async (t) => {
  const world = await evalWorld(t);
  const lineFeed = await world.bash("echo a\ngit push origin feat/x");
  assert.equal(lineFeed.allowed, false, "a push on the second line is not allowed");
  for (const quote of ['"""', "'''"]) {
    for (const end of ["\r", "\r\n"]) {
      assert.deepEqual(await world.python(`${quote}echo a${end}git push origin feat/x${quote}`), lineFeed, `${JSON.stringify(end)} in ${quote} starts a second command, a push`);
    }
  }
});

test("a tagged template is read as written, because sh passes its text to the shell without decoding it", async (t) => {
  const world = await evalWorld(t);
  const escapedQuotes = String.raw`echo \"; git push origin feat/x; echo \"`;
  const doubledBackslash = String.raw`echo \\; git push origin feat/x`;
  const escapedSpace = String.raw`git\ push origin feat/x`;
  for (const body of [escapedQuotes, doubledBackslash]) {
    const verdict = await world.tagged(body);
    assert.deepEqual(verdict, await world.bash(body), `${JSON.stringify(body)} is judged as the shell text that sh receives`);
    assert.equal(verdict.allowed, false, `${JSON.stringify(body)} runs a push after the first command, so it is not allowed`);
  }
  for (const body of [String.raw`git\x20push origin feat/x`, String.raw`git\u0020push origin feat/x`, escapedSpace, String.raw`echo \x20\u0020\040`]) {
    assert.deepEqual(await world.tagged(body), await world.bash(body), `${JSON.stringify(body)} is judged as the shell text that sh receives`);
  }
  assert.deepEqual(await world.tagged(String.raw`git\x20push origin feat/x`), { allowed: true, asked: [] });
  const continued = await world.tagged(`git \\\npush origin feat/x`);
  assert.deepEqual(continued, await world.bash(`git \\\npush origin feat/x`));
  assert.equal(continued.allowed, false, "a shell line continuation after git and a space is not a harmless command");
});

test("an octal escape in a template is held, and a carriage return in a template is judged as the line feed that JavaScript makes of it", async (t) => {
  const world = await evalWorld(t);
  for (const body of [String.raw`git\040push origin feat/x`, String.raw`git\1push origin feat/x`, String.raw`git\08push origin feat/x`, String.raw`git\8push origin feat/x`]) {
    await assertHeld(world, `${TICK}${body}${TICK}`);
  }
  for (const end of ["\r", "\r\n"]) {
    const verdict = await assertJudgedAsTheDecodedText(world, `${TICK}echo a${end}git push origin feat/x${TICK}`);
    assert.equal(verdict.allowed, false, `${JSON.stringify(end)} in a template starts a second command, a push, so it is not allowed`);
    const tagged = await world.tagged(`echo a${end}git push origin feat/x`);
    assert.deepEqual(tagged, await world.bash("echo a\ngit push origin feat/x"));
    assert.equal(tagged.allowed, false);
  }
});
