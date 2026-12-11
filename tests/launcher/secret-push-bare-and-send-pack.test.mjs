import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { kitOf } from "../../plugins/calmer/skills/calmer/scripts/clients/secrets/kit.mjs";
import { judgePush } from "../../plugins/calmer/skills/calmer/scripts/clients/secrets/push.mjs";
import { commitFile, execFor, git, makeRepo } from "../secrets/controls/gitfix.mjs";
import { tempDir } from "../secrets/controls/helpers.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { masker } from "./lib/secret-env.mjs";

const SECRET = /seems to contain a secret/;
let world;

function bareCloneOf(work) {
  const bare = join(tempDir("push-bare"), "clone.git");
  git(work, "clone", "-q", "--bare", work, bare);
  const target = join(tempDir("push-bare-target"), "target.git");
  git(work, "init", "-q", "--bare", target);
  git(bare, "remote", "add", "target", target);
  return bare;
}

before(() => {
  const home = tempDir("push-bare-home");
  const exec = execFor(home);
  const clean = makeRepo().work;
  const seeded = makeRepo().work;
  git(seeded, "switch", "-q", "-c", "feat/x");
  commitFile(seeded, "src/config.txt", `token ${SEED}\n`);
  const ports = { account: dirname(seeded), home, exec, masker, now: Date.now };
  world = { home, clean, seeded, cleanBare: bareCloneOf(clean), seededBare: bareCloneOf(seeded), ports, kit: kitOf(ports) };
});

after(() => rmSync(world.home, { recursive: true, force: true }));

const freshKit = () => Object.freeze({ ...world.kit, startedAt: Date.now() });

const judge = (text, cwd) => judgePush({ call: { kind: "shell", text, cwd }, kit: freshKit(), ports: world.ports });

async function assertSecret(text, cwd) {
  const answer = await judge(text, cwd);
  assert.equal(answer?.d, "deny", text);
  assert.match(answer.r, SECRET, text);
}

const assertClear = async (text, cwd) => assert.equal(await judge(text, cwd), null, text);

test("a push from a bare repository is scanned in that repository", async () => {
  await assertSecret("git push target feat/x", world.seededBare);
  await assertClear("git push target main", world.cleanBare);
});

test("a push from inside a git folder is scanned in that repository", async () => {
  await assertSecret("git push origin HEAD", join(world.seeded, ".git"));
  await assertClear("git push origin HEAD", join(world.clean, ".git"));
});

test("a push from a folder that holds no repository is left to git", async () => {
  await assertClear("git push origin HEAD", tempDir("push-no-repository"));
});

test("git send-pack is a push and is scanned like one", async () => {
  await assertSecret("git send-pack origin", world.seeded);
  await assertSecret("git send-pack origin HEAD:refs/heads/x", world.seeded);
  await assertSecret(`git -C ${world.seeded} send-pack origin`, world.clean);
  await assertClear("git send-pack origin", world.clean);
});
