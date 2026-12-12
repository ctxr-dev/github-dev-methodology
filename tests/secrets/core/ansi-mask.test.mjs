import assert from "node:assert/strict";
import { test } from "node:test";
import { body, githubToken, v0Masker } from "./maskers.mjs";

const ESC = "\u001b";
const CSI_8BIT = "\u009b";
const SGR = /\u001b\[[0-?]*[ -/]*[@-~]/g;
const GREP_RED = `${ESC}[01;31m${ESC}[K`;
const GREP_END = `${ESC}[m${ESC}[K`;
const BODY_FRAGMENT = (from) => body(36, from).slice(0, 8);

const between = (token, escape) => [...token].join(escape);
const withoutSgr = (text) => text.replaceAll(SGR, "");

test("a token that grep colours after its prefix is masked and no character of its body is left", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  const output = await masker.mask(`config.txt:token=${GREP_RED}ghp_${GREP_END}${token.slice(4)}\n`);
  assert.equal(withoutSgr(output), "config.txt:token=ghp_****...(40)\n");
  assert.equal(withoutSgr(output).includes(BODY_FRAGMENT(0)), false);
});

test("a token that grep colours in its middle is masked whole", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  const output = await masker.mask(`config.txt:token=${token.slice(0, 20)}${GREP_RED}${token.slice(20, 24)}${GREP_END}${token.slice(24)}\n`);
  assert.equal(withoutSgr(output), "config.txt:token=ghp_****...(40)\n");
});

test("a token with an escape sequence between every pair of characters is masked", async (t) => {
  const masker = v0Masker(t);
  for (const escape of [`${ESC}[1m`, `${ESC}[38;5;196m`, `${ESC}[K`, `${ESC}[?25h`, `${CSI_8BIT}0m`, `${ESC}(B`, `${ESC}]`, `${ESC}\\`]) {
    const output = await masker.mask(`x ${between(githubToken(), escape)} y`);
    assert.equal(output.includes("ghp_****...(40)"), true, JSON.stringify(escape));
    assert.equal(output.replaceAll(escape, "").includes(BODY_FRAGMENT(0)), false, JSON.stringify(escape));
  }
});

test("a token inside an operating-system command such as a hyperlink is masked", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  const output = await masker.mask(`${ESC}]8;;https://example.test/${token}${ESC}\\link${ESC}]8;;${ESC}\\ and ${ESC}]8;;${ESC}\\${token}\u0007`);
  assert.equal(output.includes(BODY_FRAGMENT(0)), false);
  assert.equal(output.includes("ghp_****...(40)"), true);
});

test("the colour reset inside a masked token stays in the output so the colour does not run on", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  const output = await masker.mask(`${GREP_RED}${token.slice(0, 4)}${GREP_END}${token.slice(4)} next`);
  assert.equal(output, `${GREP_RED}ghp_****...(40)${GREP_END} next`);
});

test("a colour start right before a token and a colour reset right after it both stay in the output", async (t) => {
  const masker = v0Masker(t);
  const output = await masker.mask(`id=${ESC}[32m${githubToken()}${ESC}[0m;`);
  assert.equal(output, `id=${ESC}[32mghp_****...(40)${ESC}[0m;`);
});

test("a text with escape sequences and no secret comes back byte for byte", async (t) => {
  const masker = v0Masker(t);
  const text = `${ESC}[1;32mok${ESC}[0m plain ${CSI_8BIT}2K ${ESC}]0;title\u0007 ghp_ is a prefix ${ESC}[m`;
  assert.equal(await masker.mask(text), text);
});

test("a stray escape character that starts no sequence changes nothing", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  assert.equal(await masker.mask(`${ESC}${ESC}${ESC}${token}${ESC}`), `${ESC}${ESC}${ESC}ghp_****...(40)${ESC}`);
});

test("a coloured token split at every offset of two chunks is masked as it is in one piece", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  const text = `a=${GREP_RED}${token.slice(0, 4)}${GREP_END}${token.slice(4, 30)}${GREP_RED}${token.slice(30)}${GREP_END} end`;
  const whole = await masker.mask(text);
  for (let at = 1; at < text.length; at += 1) {
    const stream = masker.createStream();
    const joined = (await masker.mask(text.slice(0, at), { stream })) + (await masker.mask(text.slice(at), { stream })) + (await masker.mask("", { stream, final: true }));
    assert.equal(joined, whole, `split at ${at}`);
  }
});

test("the block scan finds a coloured token and reports offsets of the original text", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  const text = `line one\ntoken=${GREP_RED}${token.slice(0, 4)}${GREP_END}${token.slice(4)}\n`;
  const { hits } = await masker.scan(text, { profile: "block" });
  const hit = hits.find((found) => found.rule === "betterleaks/github-pat");
  assert.notEqual(hit, undefined);
  assert.equal(withoutSgr(text.slice(hit.start, hit.end)), token);
  assert.equal(hit.line, 2);
  await assert.rejects(masker.assertSendable(text), /possible secret/);
});

test("a block hit ends at the last character of the token and not after the colour codes that follow it", async (t) => {
  const masker = v0Masker(t);
  const token = githubToken();
  const text = `token=${token}${GREP_END} rest`;
  const { hits } = await masker.scan(text, { profile: "block" });
  const hit = hits.find((found) => found.rule === "betterleaks/github-pat");
  assert.equal(text.slice(hit.start, hit.end), token);
});

test("an exact value of the environment is masked when escape sequences split it", async (t) => {
  const value = `Zq9${body(30, 7)}`;
  const masker = v0Masker(t, { env: { DEPLOY_TOKEN: value } });
  const output = await masker.mask(`v=${value.slice(0, 10)}${ESC}[1m${value.slice(10)}`);
  assert.equal(output.includes(value.slice(12, 24)), false);
});
