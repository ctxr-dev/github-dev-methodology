import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { contributeFacts, identityOf } from "../../plugins/calmer/skills/calmer/scripts/core/authority/contribute-facts.mjs";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as deny from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { gitIn, makeRepo } from "../seams/lib/repo.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { contextOf } from "./lib/decide-kit.mjs";

const decide = createDecider([deny, lock]);
const FORK = "github.com/alex/calmer";
const SPELLINGS = Object.freeze([
  "ssh://git@ssh.github.com:443/alex/calmer.git",
  "git@ssh.github.com:alex/calmer.git",
  "https://www.github.com/alex/calmer.git",
  "https://x.github.com/alex/calmer.git",
  "https://github.com./alex/calmer.git",
  "https://github.com/alex%2Fcalmer.git",
  "https://github.com/alex/%63almer.git",
]);
const NOT_THE_FORK = Object.freeze(["https://github.com.evil.example/alex/calmer.git", "https://github.com/alex/calmer-tools.git", "ssh://git@ssh.github.com:443/bob/calmer.git"]);

const git = (args, cwd) => {
  const done = spawnSync("git", args, { cwd, encoding: "utf8" });
  return { status: done.status, stdout: done.stdout ?? "" };
};

function world(t) {
  const home = realpathSync(tmpDir(t, "ct-home-"));
  const clonePath = join(home, "clones/github.com/ctxr-dev/calmer");
  mkdirSync(clonePath, { recursive: true });
  gitIn(clonePath, "init", "-q", "-b", "main");
  gitIn(clonePath, "remote", "add", "origin", "https://github.com/ctxr-dev/calmer.git");
  gitIn(clonePath, "remote", "add", "fork", "https://github.com/alex/calmer.git");
  gitIn(clonePath, "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "base");
  const own = makeRepo(t, { "a.txt": "a\n" });
  gitIn(own, "remote", "add", "origin", "https://github.com/alex/own-project.git");
  return { home, own };
}

function cloneWith(t, origin) {
  const dir = tmpDir(t, "ct-second-");
  gitIn(dir, "init", "-q", "-b", "main");
  gitIn(dir, "remote", "add", "origin", origin);
  return dir;
}

function contextAt(cwd, home) {
  const facts = contributeFacts({ git, cwd, calmerHome: home, realpath: realpathSync, forkIdentities: () => new Set([FORK]) });
  return contextOf({ cwd, contributeFacts: facts });
}

test("a plain push from a clone of the fork is denied however the origin of that clone is spelled", async (t) => {
  const w = world(t);
  for (const spelling of SPELLINGS) {
    const clone = cloneWith(t, spelling);
    for (const text of ["git push origin HEAD", "git push"]) {
      const result = await decide(text, contextAt(clone, w.home));
      assert.equal(result.decision, "deny", `${spelling}: ${text}`);
      assert.equal(result.rule, "plain-push", `${spelling}: ${text}`);
    }
  }
});

test("a push to a url of the fork is denied from any repository, whatever the spelling of that url", async (t) => {
  const w = world(t);
  for (const spelling of SPELLINGS) {
    const result = await decide(`git push ${spelling} HEAD`, contextAt(w.own, w.home));
    assert.equal(result.decision, "deny", spelling);
    assert.equal(result.rule, "plain-push", spelling);
  }
});

test("a url that only looks like the fork is not the fork", async (t) => {
  const w = world(t);
  for (const spelling of NOT_THE_FORK) {
    const result = await decide(`git push ${spelling} HEAD`, contextAt(w.own, w.home));
    assert.equal(result.findings.some((entry) => entry.rule === "plain-push"), false, spelling);
  }
});

test("the identity of a push url is the host that git and gh reach, with owner and repository", () => {
  for (const spelling of SPELLINGS) assert.equal(identityOf(spelling), FORK, spelling);
  assert.equal(identityOf("https://github.com.evil.example/alex/calmer.git"), "github.com.evil.example/alex/calmer");
});
