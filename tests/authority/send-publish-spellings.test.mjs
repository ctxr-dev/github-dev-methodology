import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { matchSendForm } from "../../plugins/calmer/skills/calmer/scripts/core/authority/send-forms.mjs";

const data = loadGuardData(join(SKILL_DIR, "assets/guard")).sendForms;
const klass = (text) => matchSendForm(text.split(" "), data.forms)?.class ?? null;
const publishes = (texts) => texts.forEach((text) => assert.equal(klass(text), "publish", text));
const notPublishes = (texts) => texts.forEach((text) => assert.notEqual(klass(text), "publish", text));

test("the spellings of npm publish that npm resolves, and gem push, are a publish", () => {
  publishes(["npm pu", "npm pub", "npm publ", "npm publi", "npm publis", "npm publish", "gem pu a.gem", "gem pus a.gem", "gem push a.gem"]);
});

test("a global option with a value before the verb does not hide a publish", () => {
  publishes(["npm -w pkg publish", "npm --workspace pkg publish", "npm --workspace=pkg publish", "npm --registry https://r.example/ publish", "npm --registry=https://r.example/ pub", "npm --prefix dir publish", "npm --userconfig rc publish", "pnpm --filter pkg publish", "pnpm -C dir publish", "docker --context c push img", "docker -H tcp://h:1 image push img"]);
});

test("a cargo toolchain before the verb does not hide a publish", () => {
  publishes(["cargo +nightly publish", "cargo +stable publish --dry-run", "cargo +1.80.0 publish -p crate"]);
});

test("a pnpm or yarn publish is a publish", () => {
  publishes(["pnpm publish", "yarn publish", "yarn npm publish"]);
});

test("docker image push, podman push and podman image push are a publish", () => {
  publishes(["docker image push img", "podman push img", "podman image push img"]);
});

test("a call that only looks like a publish is not a publish", () => {
  notPublishes(["npm pack", "npm prune", "npm run publish", "npm -w pkg test", "npm --registry https://r.example/ install", "docker image ls", "docker --context c ps", "podman pull img", "cargo +nightly build", "cargo +nightly test", "pnpm install", "pnpm -C dir install", "yarn install", "yarn npm whoami", "gem pristine", "gem install a"]);
});
