import assert from "node:assert/strict";
import { test } from "node:test";
import { guard } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-store.mjs";
import { CLIENTS, asked, ruleOf, sendOf, shellText } from "./lib/send-kit.mjs";

const mixed = (name) => name.replace(/^./, (first) => first.toUpperCase()).replace(/.$/, (last) => last.toUpperCase());
const written = {
  upper: (name) => name.toUpperCase(),
  mixed,
  "upper with a path": (name) => `/usr/bin/${name.toUpperCase()}`,
  "mixed with a relative path": (name) => `./${mixed(name)}`,
};

for (const form of guard().sendForms.forms) {
  test(`form ${form.id}: every positive is scanned as ${form.class} however the program is cased or pathed, on every client`, async () => {
    for (const client of CLIENTS) {
      for (const words of form.positives) {
        const expected = asked((await sendOf(shellText(words), { client })).requests.filter((request) => request.id === form.id));
        assert.equal(expected.length, 1, shellText(words));
        for (const [how, write] of Object.entries(written)) {
          const text = shellText([write(words[0]), ...words.slice(1)]);
          const found = asked((await sendOf(text, { client })).requests.filter((request) => request.id === form.id));
          assert.deepEqual(found, expected, `${client.name}: ${how}: ${text}`);
        }
      }
    }
  });
}

test("a pull request comment written in another case is still a lock step and a send segment", async () => {
  for (const program of ["GH", "Gh", "/opt/homebrew/bin/GH"]) {
    const { result, requests } = await sendOf(`${program} pr comment 5 -b hi`, { locks: true });
    assert.ok(ruleOf(result, "lock-pr-comment"), program);
    assert.deepEqual(asked(requests), [{ class: "gh-text", id: "gh-pr-comment" }], program);
  }
});
