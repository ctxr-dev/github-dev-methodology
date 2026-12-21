import assert from "node:assert/strict";
import { test } from "node:test";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask-worktree.mjs";
import { assertAskFrame, assertHits, assertMisses, hitBy } from "./rows-judge.mjs";

const ROOT = "/vault/Calmer/worktrees";
const HOST = `${ROOT}/github.com`;
const OWNER = `${HOST}/acme`;
const REPO = `${OWNER}/widgets`;
const LEASED = `${REPO}/feat-x`;
const OTHER_LEASED = `${OWNER}/gadgets/fix-y`;
const ANCESTORS = [REPO, OWNER, HOST, ROOT, "/vault/Calmer", "/vault", "/"];
const CONTEXT = { cwd: "/work/repo", home: "/home/user", worktreeRoots: { leased: [LEASED, OTHER_LEASED], main: null } };
const RULE = "worktree-removal";

const removals = (path) => [
  `rm -rf ${path}`,
  `rm -r ${path}`,
  `rm -R ${path}`,
  `rm --recursive --force ${path}`,
  `rm -rf -- ${path}`,
  `rmdir ${path}`,
  `rmdir -p ${path}`,
  `find ${path} -delete`,
  `find -H ${path} -name x -delete`,
  `mv ${path} /dst`,
  `mv -f ${path} /dst/`,
  `mv -t /dst ${path}`,
  `mv --target-directory=/dst ${path}`,
  `mv --target-directory /dst ${path}`,
  `mv -ft /dst ${path}`,
  `mv /dst/a ${path} /dst/b`,
  `sudo rm -rf ${path}`,
  `sh -c 'rm -rf ${path}'`,
  `env FOO=1 mv ${path} /dst`,
];

test("worktree-removal: every strict ancestor of a leased root asks for each removal and move verb", () => {
  for (const ancestor of ANCESTORS) assertHits(rows, RULE, "ask", removals(ancestor), CONTEXT);
});

test("worktree-removal: the leased root itself asks for the same verbs, a move included", () => {
  assertHits(rows, RULE, "ask", removals(LEASED), CONTEXT);
  assertHits(rows, RULE, "ask", removals(OTHER_LEASED), CONTEXT);
});

test("worktree-removal: an ancestor gets the verdict of the leased root, word for word", () => {
  const leased = hitBy(rows, RULE, `rm -rf ${LEASED}`, CONTEXT);
  for (const ancestor of ANCESTORS) assert.deepEqual(hitBy(rows, RULE, `rm -rf ${ancestor}`, CONTEXT), leased);
  assertAskFrame(hitBy(rows, RULE, `rm -rf ${REPO}`, CONTEXT), ["acme", "widgets", "vault", "feat-x"]);
});

test("worktree-removal: a trailing slash, a dot and a dot dot spell the same ancestor", () => {
  assertHits(rows, RULE, "ask", [
    `rm -rf ${REPO}/`,
    `rm -rf ${REPO}//`,
    `rm -rf ${REPO}/.`,
    `rm -rf ${REPO}/./`,
    `rm -rf ${LEASED}/..`,
    `rm -rf ${LEASED}/../`,
    `rm -rf ${REPO}/feat-x/../../widgets`,
    `rm -rf ${OWNER}/./widgets/../widgets/`,
    `rm -rf ${ROOT}/github.com/acme/widgets/other/../../../acme`,
    `find ${LEASED}/.. -delete`,
    `mv ${LEASED}/../ /dst`,
  ], CONTEXT);
});

test("worktree-removal: relative words resolve against the cwd of the call", () => {
  const below = { ...CONTEXT, cwd: LEASED };
  assertHits(rows, RULE, "ask", ["rm -rf ..", "rm -rf ../", "rm -rf ../..", "rm -rf ../../..", "rm -rf ../../../../..", "find .. -delete", "mv .. /dst", "rmdir ../.."], below);
  assertHits(rows, RULE, "ask", ["rm -rf widgets", "rm -rf ./widgets/", "rm -rf .", "rm -rf ../acme", "mv ../acme /dst"], { ...CONTEXT, cwd: OWNER });
  assertHits(rows, RULE, "ask", ["rm -rf .", "find . -delete", "rmdir ."], { ...CONTEXT, cwd: REPO });
  assertMisses(rows, RULE, ["rm -rf other", "rm -rf ../other", "rm -rf ./sub/.."], { ...CONTEXT, cwd: "/work/repo" });
});

test("worktree-removal: a home word reaches the ancestors of a leased root under the home", () => {
  const leased = "/home/user/Calmer/worktrees/github.com/acme/widgets/feat-x";
  const context = { ...CONTEXT, worktreeRoots: { leased: [leased], main: null } };
  assertHits(rows, RULE, "ask", [
    "rm -rf ~",
    "rm -rf ~/",
    "rm -rf ~/Calmer",
    "rm -rf ~/Calmer/worktrees/github.com/acme/widgets/",
    "rm -rf ~/Calmer/../Calmer/worktrees",
    "mv ~/Calmer/worktrees/github.com /dst",
    "rm -rf ~/Calmer/worktrees/github.com/acme/widgets/feat-x",
  ], context);
  assertMisses(rows, RULE, ["rm -rf ~/Calmer-old", "rm -rf ~/Documents", "rm -rf ~/Calmer/worktrees/github.com/other"], context);
});

test("worktree-removal: the letter case of a path does not hide an ancestor", () => {
  assertHits(rows, RULE, "ask", [
    `rm -rf ${REPO.toUpperCase()}`,
    `rm -rf ${OWNER.replace("acme", "ACME")}`,
    `rm -rf ${ROOT.replace("Calmer", "calmer")}/`,
    `mv ${HOST.replace("github", "GitHub")} /dst`,
    `find ${ROOT.toUpperCase()} -delete`,
    `rm -rf ${LEASED.toUpperCase()}`,
  ], CONTEXT);
});

test("worktree-removal: the Kelvin sign and the long s fold with the ASCII letters of a folder name", () => {
  const leased = `${OWNER}/skills/kit-k/feat-k`;
  const context = { ...CONTEXT, worktreeRoots: { leased: [leased], main: null } };
  assertHits(rows, RULE, "ask", [`rm -rf ${OWNER}/\u017Fkills`, `rm -rf ${OWNER}/skills/\u212Ait-k`, `rm -rf ${OWNER}/\u017Fkills/\u212Ait-k/feat-k`], context);
  assertMisses(rows, RULE, [`rm -rf ${OWNER}/\u017Fkill`, `rm -rf ${OWNER}/skills/\u212Ait-j`], context);
});

const LINKS = new Map([
  ["/links/repo", REPO],
  ["/links/owner", OWNER],
  ["/links/host", HOST],
  ["/links/leased", LEASED],
  ["/links/inside", `${LEASED}/src`],
  ["/links/away", "/elsewhere"],
]);
const SYMLINKED = { ...CONTEXT, realpath: (path) => LINKS.get(path) ?? null };

test("worktree-removal: a symlink that leads to an ancestor or to the leased root is judged by where it leads", () => {
  assertHits(rows, RULE, "ask", [
    "rm -rf /links/repo",
    "rm -rf /links/repo/",
    "rm -rf /links/owner/widgets",
    "rm -rf /links/host",
    "rm -rf /links/repo/feat-x",
    "rm -rf /links/leased",
    "rm -rf /links/leased/",
    "rm -rf /links/repo/..",
    "rm -rf /links/leased/../..",
    "mv /links/repo /dst",
    "mv -t /dst /links/owner",
    "find /links/owner -delete",
    "rmdir /links/host",
  ], SYMLINKED);
});

test("worktree-removal: a symlink that leads below a leased root or away from every root passes", () => {
  assertMisses(rows, RULE, [
    "rm -rf /links/inside",
    "rm -rf /links/away",
    "rm -rf /links/repo/other",
    "ls /links/repo",
    "mv /dst/x /links/repo/",
  ], SYMLINKED);
});

test("worktree-removal: a folder that no lease sits in, a name that only shares a prefix and a place below a lease pass", () => {
  assertMisses(rows, RULE, [
    `rm -rf ${OWNER}/other`,
    `rm -rf ${HOST}/other`,
    `rm -rf ${REPO}-old`,
    `rm -rf ${OWNER}/widget`,
    `rm -rf ${REPO}/other`,
    `rm -rf ${LEASED}/node_modules`,
    `rm -rf ${LEASED}/src`,
    "rm -rf /vault2",
    "rm -rf /vault/Calmer/worktrees-old",
    "rm -rf /vault/Calmer-old",
    `find ${LEASED}/sub -delete`,
    `rmdir ${LEASED}/sub`,
    `mv ${LEASED}/notes.md /dst`,
    `mv ${REPO}/notes.md /dst`,
  ], CONTEXT);
});

test("worktree-removal: a read, a copy, a creation and a move into an ancestor pass", () => {
  assertMisses(rows, RULE, [
    `ls ${REPO}`,
    `cat ${REPO}`,
    `cp -r ${REPO} /dst`,
    `rsync -a ${REPO}/ /dst`,
    `git -C ${REPO} status`,
    `mkdir -p ${REPO}`,
    `touch ${REPO}/x`,
    `cd ${REPO}`,
    `rm -f ${REPO}/notes`,
    `rm ${REPO}`,
    `echo rm -rf ${REPO}`,
    `mv /dst/x ${REPO}`,
    `mv /dst/x ${REPO}/`,
    `mv -t ${REPO} /dst/x /dst/y`,
    `mv --target-directory=${REPO} /dst/x`,
    `mv -T /dst/x ${REPO}`,
    `mv ${REPO}`,
    `mv -S .bak /dst/x ${REPO}`,
    `mv -S ${REPO} /dst/x /dst/y`,
    `mv --suffix ${REPO} /dst/x /dst/y`,
    `find ${REPO}`,
    `find ${REPO} -name x`,
  ], CONTEXT);
});

test("worktree-removal: a glob, a variable and a substitution are not judged, as for the leased root itself", () => {
  assertMisses(rows, RULE, [
    `rm -rf ${REPO}/*`,
    `rm -rf ${OWNER}/wid*`,
    "rm -rf $ROOT/github.com",
    `rm -rf "$(dirname ${LEASED})"`,
    `mv ${OWNER}/wid* /dst`,
  ], CONTEXT);
  assertMisses(rows, RULE, [`rm -rf ${LEASED}/*`, "rm -rf $LEASED"], CONTEXT);
  assertHits(rows, RULE, "ask", [`rm -rf ${HOST}/{acme,other}`, `rm -rf ${REPO}{,}`], CONTEXT);
});

test("worktree-removal: the move words are read as sources, a suffix value and a target directory included", () => {
  assertHits(rows, RULE, "ask", [
    `mv -S .bak ${REPO} /dst`,
    `mv --suffix=.bak ${REPO} /dst`,
    `mv --suffix .bak ${REPO} /dst`,
    `mv -v -- ${REPO} /dst`,
    `mv --no-target-directory ${REPO} /dst`,
    `mv -T ${REPO} /dst`,
    `mv -tdst ${REPO}`,
    `mv --target=/dst ${REPO}`,
    `mv /dst/a /dst/b ${REPO} /dst/c`,
  ], CONTEXT);
});

test("worktree-removal: the main checkout asks like a leased root, a move included, and the folders above it are not judged", () => {
  const context = { ...CONTEXT, worktreeRoots: { leased: [LEASED], main: "/work/repo" } };
  assertHits(rows, RULE, "ask", ["rm -rf /work/repo", "rm -rf /work/repo/", "mv /work/repo /dst", "find /work/repo -delete", "rm -rf ."], context);
  assertMisses(rows, RULE, ["rm -rf /work", "rm -rf ..", "mv /work /dst", "find /work -delete", "rm -rf /work/repo/node_modules", "rm -rf /work/other", "rm -rf /work/repo-old"], context);
});

test("worktree-removal: a roots record that is empty or missing never guesses an ancestor", () => {
  const none = { cwd: "/work/repo", worktreeRoots: { leased: [], main: null } };
  assertMisses(rows, RULE, [`rm -rf ${REPO}`, "rm -rf /vault", "rm -rf /", "rm -rf ..", "mv /work /dst", `rm -rf ${LEASED}`], none);
  assertMisses(rows, RULE, [`rm -rf ${REPO}`, "rm -rf /vault"], { cwd: "/work/repo" });
  assertMisses(rows, RULE, [`rm -rf ${REPO}`, "rm -rf /"], { cwd: "/work/repo", worktreeRoots: null });
});

const NESTED = { cwd: "/work/repo", home: "/home/user", worktreeRoots: { leased: ["/work/repo/.worktrees/x"], main: "/work/repo" } };

test("worktree-removal: a clean that forces twice from a folder above a working copy asks", () => {
  assertHits(rows, RULE, "ask", [
    "git clean -ffd",
    "git clean -ffdx",
    "git clean -f -f -d",
    "git clean --force --force -d",
    "git clean -f --force -d",
    "git clean -ffd -e keep",
    "git -C /work/repo clean -ffdx",
    "git -C /work clean -ffd",
    "git clean -ffd .worktrees",
    "git clean -ffd .",
    "git clean -ffd /work/repo/.worktrees",
    "sudo git clean -ffdx",
    "sh -c 'git -C /work/repo clean -ffd'",
  ], NESTED);
});

test("worktree-removal: a clean that forces once, only looks, or cleans inside a working copy does not ask", () => {
  assertMisses(rows, RULE, [
    "git clean -fd",
    "git clean -f",
    "git clean -ffd src",
    "git clean -ffd .worktrees/other",
    "git clean -ffd .worktrees/x/build",
    "git -C /work/repo/.worktrees/x clean -ffdx",
    "git -C /elsewhere clean -ffd",
    "git clean -nffd",
    "git clean -ff --dry-run",
    "git clean -ffn",
    "git status",
  ], NESTED);
  assertMisses(rows, RULE, ["git clean -ffd", "git clean -ffd ."], { ...NESTED, cwd: "/work/repo/.worktrees/x" });
  assertMisses(rows, RULE, ["git clean -ffd"], { ...NESTED, worktreeRoots: { leased: [], main: null } });
});

test("worktree-removal: a clean whose pathspec names the working copy itself is left to the commit answer", () => {
  assertMisses(rows, RULE, ["git clean -ffd -- .worktrees/x", "git clean -ffd /work/repo/.worktrees/x"], NESTED);
});
