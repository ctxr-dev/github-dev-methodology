import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { basename, dirname } from "node:path";
import { after, before, test } from "node:test";
import { kitOf } from "../../plugins/calmer/skills/calmer/scripts/clients/secrets/kit.mjs";
import { judgePush } from "../../plugins/calmer/skills/calmer/scripts/clients/secrets/push.mjs";
import { commitFile, execFor, git, makeRepo } from "../secrets/controls/gitfix.mjs";
import { tempDir } from "../secrets/controls/helpers.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { masker } from "./lib/secret-env.mjs";

const SECRET = /seems to contain a secret/;
const MISSING = "/calmer-no-such-folder-for-push-tests";
let world;

before(() => {
  const home = tempDir("push-folder-home");
  const exec = execFor(home);
  const clean = makeRepo().work;
  const seeded = makeRepo().work;
  git(seeded, "switch", "-q", "-c", "feat/x");
  commitFile(seeded, "src/config.txt", `token ${SEED}\n`);
  const ports = { account: dirname(seeded), home, exec, masker, now: Date.now };
  world = { home, clean, seeded, ports, kit: kitOf(ports) };
});

after(() => rmSync(world.home, { recursive: true, force: true }));

const freshKit = (startedAt = Date.now()) => Object.freeze({ ...world.kit, startedAt });

const judge = (text, cwd = world.clean, extra = {}) => judgePush({ call: { kind: "shell", text, cwd }, kit: freshKit(), ports: { ...world.ports, ...extra } });

async function assertSecret(text, cwd, extra) {
  const answer = await judge(text, cwd, extra);
  assert.equal(answer?.d, "deny", text);
  assert.match(answer.r, SECRET, text);
}

async function assertHidden(text, cwd, extra) {
  const answer = await judge(text, cwd, extra);
  assert.deepEqual(answer, { d: "deny", r: world.kit.texts.hiddenPush }, text);
}

const assertClear = async (text, cwd, extra) => assert.equal(await judge(text, cwd, extra), null, text);

test("a push after cd into another repository is scanned in that repository", async () => {
  await assertSecret(`cd ${world.seeded} && git push origin HEAD`);
});

test("a push after cd with a semicolon is scanned in that repository", async () => {
  await assertSecret(`cd ${world.seeded}; git push origin HEAD`);
});

test("a push inside a subshell that changes folder is scanned in that repository", async () => {
  await assertSecret(`(cd ${world.seeded}; git push origin HEAD)`);
});

test("a push after pushd is scanned in that repository", async () => {
  await assertSecret(`pushd ${world.seeded} && git push origin HEAD`);
});

test("a push after builtin cd or command cd is scanned in that repository", async () => {
  await assertSecret(`builtin cd ${world.seeded} && git push origin HEAD`);
  await assertSecret(`command cd ${world.seeded} && git push origin HEAD`);
});

test("a push after a relative cd is scanned in that repository", async () => {
  await assertSecret(`cd ${basename(world.seeded)} && git push origin HEAD`, dirname(world.seeded));
});

test("a push after cd to a home folder path is scanned in that repository", async () => {
  await assertSecret(`cd ~/${basename(world.seeded)} && git push origin HEAD`);
});

test("a push after cd and an unrelated command is scanned in that repository", async () => {
  await assertSecret(`cd ${world.seeded} && git status && git push origin HEAD`);
});

test("a push after several folder changes is scanned in the last folder", async () => {
  await assertSecret(`cd ${world.clean} && cd ${world.seeded} && git push origin HEAD`);
});

test("a push after a cd that may fail is scanned in the folder it started in", async () => {
  await assertSecret(`cd ${MISSING}; git push origin HEAD`, world.seeded);
  await assertSecret(`cd ${MISSING} || true; git push origin HEAD`, world.seeded);
  await assertSecret(`cd ${MISSING} && true; git push origin HEAD`, world.seeded);
});

test("a push that only runs when the cd worked is not scanned in the folder it started in", async () => {
  await assertClear(`cd ${world.clean} && git push origin HEAD`, world.seeded);
  await assertClear(`cd ${MISSING} && git push origin HEAD`, world.seeded);
});

test("a push after a subshell that changed folder is scanned in the folder the call started in", async () => {
  await assertSecret(`(cd ${world.clean} && git status); git push origin HEAD`, world.seeded);
  await assertClear(`(cd ${world.seeded} && git status); git push origin HEAD`);
});

test("a push after cd into a clean repository finds nothing", async () => {
  await assertClear(`cd ${world.clean} && git push origin HEAD`);
});

test("a push in a shell started after cd is scanned in the folder of that cd", async () => {
  await assertSecret(`bash -c 'cd ${world.seeded} && git push origin HEAD'`);
});

test("git -C and cd together name the repository of the push", async () => {
  await assertSecret(`cd ${dirname(world.seeded)} && git -C ${basename(world.seeded)} push origin HEAD`);
});

test("a push under env -C, env --chdir or sudo -D is denied closed", async () => {
  await assertHidden(`env -C ${world.seeded} git push origin HEAD`);
  await assertHidden(`env --chdir=${world.seeded} git push origin HEAD`);
  await assertHidden(`sudo -D ${world.seeded} git push origin HEAD`);
});

test("a push in a child shell is scanned in every folder the call visited", async () => {
  await assertSecret(`cd ${world.seeded} && bash -c 'git push origin HEAD'`);
  await assertSecret(`cd ${world.seeded} && echo "$(git push origin HEAD)"`);
  await assertClear(`cd ${world.clean} && bash -c 'git push origin HEAD'`);
});

test("a push in a child shell after a folder change that cannot be read is denied closed", async () => {
  await assertHidden('cd "$REPO_DIR" && bash -c \'git push origin HEAD\'');
  await assertHidden(`eval "cd ${world.clean}"; bash -c 'git push origin HEAD'`);
});

test("a push whose folder cannot be read is denied closed", async () => {
  await assertHidden('cd "$REPO_DIR" && git push origin HEAD');
  await assertHidden("cd $(git rev-parse --show-toplevel) && git push origin HEAD");
  await assertHidden("cd && git push origin HEAD");
  await assertHidden("cd - && git push origin HEAD");
  await assertHidden("cd ~other && git push origin HEAD");
  await assertHidden(`cd ${world.clean} && popd && git push origin HEAD`);
  await assertHidden('git -C "$REPO_DIR" push origin HEAD');
  await assertHidden("git -C ~other push origin HEAD");
  await assertHidden("git -C {} push origin HEAD");
});

test("git -C with a home folder path is scanned in that repository", async () => {
  await assertSecret(`git -C ~/${basename(world.seeded)} push origin HEAD`);
});

test("pushd with the stack still readable keeps the folder until popd", async () => {
  await assertClear(`pushd ${world.clean} && git push origin HEAD && popd`, world.seeded);
});

test("a push without any folder change is still scanned in the call folder", async () => {
  await assertSecret("git push origin HEAD", world.seeded);
  await assertClear("git push origin HEAD", world.clean);
  await assertClear("git status", world.seeded);
  await assertClear(`cd ${world.seeded} && git status`);
});

test("a push through a git verb that is not a built-in command is denied closed", async () => {
  await assertHidden("git -c alias.p=push p origin HEAD");
  await assertHidden("git -calias.p=push p origin HEAD");
  await assertHidden("PUSHCMD=push git --config-env=alias.p=PUSHCMD p origin HEAD");
  await assertHidden("GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.p GIT_CONFIG_VALUE_0=push git p origin HEAD");
  await assertHidden("git config alias.p push && git p origin HEAD");
  await assertHidden("git subtree push --prefix=x origin main");
});

test("a git verb that is not a built-in command is not denied when no push is named", async () => {
  await assertClear("git -c alias.l=log l");
  await assertClear("git -c alias.l=log l", world.seeded);
});

test("a git option with a value does not hide the push verb", async () => {
  await assertSecret("git -c user.name=x push origin HEAD", world.seeded);
  await assertClear("git -c user.name=x push origin HEAD", world.clean);
  await assertSecret("git -c user.name=x -C . push origin HEAD", world.seeded);
});

test("a push in a repository chosen by the environment is denied closed", async () => {
  await assertHidden(`GIT_DIR=${world.seeded}/.git git push origin HEAD`);
  await assertHidden(`env GIT_WORK_TREE=${world.seeded} git push origin HEAD`);
});

test("a program other than git that names push is scanned only where its folder is known", async () => {
  await assertSecret("docker push example/image", world.seeded);
  await assertSecret(`cd ${world.seeded} && make push`);
  await assertClear('cd "$REPO_DIR" && docker push example/image', world.seeded);
});

test("a cd in a pipeline or a background job does not move the shell", async () => {
  await assertClear(`cd ${world.seeded} | cat; git push origin HEAD`);
  await assertClear(`cat | cd ${world.seeded}; git push origin HEAD`);
  await assertClear(`cd ${world.seeded} & git push origin HEAD`);
  await assertSecret("git push origin HEAD | cat", world.seeded);
});

test("a negated cd runs the branch that follows in the folder it made", async () => {
  await assertSecret(`! cd ${world.seeded} || git push origin HEAD`);
  await assertClear(`! cd ${world.seeded} && git push origin HEAD`);
});

test("a push after a command that may change the folder is denied closed", async () => {
  await assertHidden(`eval "cd ${world.clean}"; git push origin HEAD`, world.seeded);
  await assertHidden("source ./moves.sh; git push origin HEAD", world.seeded);
  await assertHidden(". ./moves.sh; git push origin HEAD", world.seeded);
  await assertHidden(`$MOVE ${world.clean}; git push origin HEAD`, world.seeded);
});

test("a push inside a test, braces, a condition or a loop is scanned in the folder of the cd before it", async () => {
  await assertSecret(`[ -d ${world.seeded} ] && cd ${world.seeded} && git push origin HEAD`);
  await assertSecret(`[[ -d ${world.seeded} ]] && cd ${world.seeded} && git push origin HEAD`);
  await assertSecret(`{ cd ${world.seeded}; git push origin HEAD; }`);
  await assertSecret(`if cd ${world.seeded}; then git push origin HEAD; fi`);
  await assertSecret(`for name in one; do cd ${world.seeded}; git push origin HEAD; done`);
  await assertSecret(`cd ${world.seeded}\ngit push origin HEAD`);
});

test("a push that find runs in the folder of each match is denied closed", async () => {
  await assertHidden(`find ${world.seeded} -maxdepth 0 -execdir git push origin HEAD \\;`);
  await assertHidden(`find ${world.seeded} -maxdepth 0 -okdir git push origin HEAD \\;`);
  await assertSecret(`find ${world.seeded} -maxdepth 0 -exec git push origin HEAD \\;`, world.seeded);
});

test("a relative cd is denied closed when CDPATH may change where it goes, and a cd from here is not", async () => {
  const env = { CDPATH: "/elsewhere" };
  await assertHidden(`cd ${basename(world.seeded)} && git push origin HEAD`, dirname(world.seeded), { env });
  await assertSecret(`cd ./${basename(world.seeded)} && git push origin HEAD`, dirname(world.seeded), { env });
  await assertSecret(`cd ${basename(world.seeded)} && git push origin HEAD`, dirname(world.seeded), { env: {} });
});

test("a home folder comes from HOME of the call, then from the account, and a quoted tilde is a plain name", async () => {
  const text = `cd ~/${basename(world.seeded)} && git push origin HEAD`;
  await assertSecret(text, world.clean, { account: "/calmer-no-such-account", env: { HOME: dirname(world.seeded) } });
  await assertClear('cd "~" && git push origin HEAD', world.clean, { account: world.seeded });
});

test("a push after more folder changes than can be followed is denied closed", async () => {
  const moves = Array.from({ length: 6 }, (_, index) => `cd d${index} || true`).join("; ");
  await assertHidden(`${moves}; git push origin HEAD`);
});

test("a push judged after the hook deadline is denied closed as too large to check", async () => {
  const late = freshKit(Date.now() - world.kit.deadlineMs - 1000);
  const answer = await judgePush({ call: { kind: "shell", text: "git push origin HEAD", cwd: world.seeded }, kit: late, ports: world.ports });
  assert.equal(answer?.d, "deny");
  assert.match(answer.r, /too large to check here/);
});
