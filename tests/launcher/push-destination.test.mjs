import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { ExecRefused } from "../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { git } from "../worktrees/lib/env.mjs";
import { cloneOf } from "./lib/folder-clone.mjs";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const UPSTREAM_URL = "https://github.com/ctxr-dev/calmer.git";
const OWN_URL = "https://github.com/alex/private-app.git";
const THIRD_URL = "https://github.com/someone/else.git";
const UPSTREAM_LAYER = Object.freeze({ "github.com/ctxr-dev/calmer": { push: "never" } });
const ASKED = Object.freeze({ claude: "ask", codex: "deny", omp: "deny" });
const REFSPEC = "HEAD:refs/heads/x";

function configured(t, remotes, settings) {
  const clone = cloneOf(t, remotes);
  for (const [key, value] of Object.entries(settings)) git(clone, "config", key, value);
  return clone;
}

async function wrongVerdicts(world, shapes, t, expectedOf) {
  const wrong = [];
  for (const [shape, { make, calls }] of Object.entries(shapes)) {
    const clone = make(t);
    for (const caller of CALLERS) {
      for (const text of calls) {
        const verdict = (await judgeFrom(world, caller, text, clone)).d;
        if (verdict !== expectedOf(caller)) wrong.push(`${caller.client}: ${shape}: ${text}: ${verdict}`);
      }
    }
  }
  return wrong;
}

const TO_UPSTREAM = Object.freeze({
  "a fork whose remote named upstream is the upstream": {
    make: (t) => cloneOf(t, { origin: OWN_URL, upstream: UPSTREAM_URL }),
    calls: [
      `git push upstream ${REFSPEC}`,
      `git push ${UPSTREAM_URL} ${REFSPEC}`,
      "git push -u upstream HEAD",
      "git push --tags upstream",
      "git push -o ci.skip upstream HEAD",
      `git send-pack upstream ${REFSPEC}`,
      `git push git@github.com:ctxr-dev/calmer.git ${REFSPEC}`,
      `git push ssh://git@github.com/ctxr-dev/calmer ${REFSPEC}`,
      `git push https://github.com/CTXR-DEV/Calmer ${REFSPEC}`,
    ],
  },
  "a clone with only a remote named upstream": {
    make: (t) => cloneOf(t, { upstream: UPSTREAM_URL }),
    calls: [`git push upstream ${REFSPEC}`],
  },
  "a clone whose remote named upstream has a scp address": {
    make: (t) => cloneOf(t, { origin: OWN_URL, upstream: "git@github.com:ctxr-dev/calmer.git" }),
    calls: [`git push upstream ${REFSPEC}`],
  },
  "a clone whose origin has a push address that is the upstream": {
    make: (t) => configured(t, { origin: OWN_URL }, { "remote.origin.pushurl": UPSTREAM_URL }),
    calls: [`git push origin ${REFSPEC}`, "git push", "git push -u origin HEAD"],
  },
  "a clone whose origin has a second push address that is the upstream": {
    make: (t) => {
      const clone = configured(t, { origin: OWN_URL }, { "remote.origin.pushurl": OWN_URL });
      git(clone, "config", "--add", "remote.origin.pushurl", UPSTREAM_URL);
      return clone;
    },
    calls: ["git push"],
  },
  "a clone whose remote.pushDefault is the upstream": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "remote.pushDefault": "upstream" }),
    calls: ["git push", "git push --tags"],
  },
  "a clone whose branch pushRemote is the upstream": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "branch.trunk.pushRemote": "upstream" }),
    calls: ["git push"],
  },
  "a clone whose branch remote is the upstream": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "branch.trunk.remote": "upstream" }),
    calls: ["git push"],
  },
  "a clone whose branch pushRemote beats its remote.pushDefault": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "remote.pushDefault": "origin", "branch.trunk.pushRemote": "upstream" }),
    calls: ["git push"],
  },
  "a clone whose remote.pushDefault beats its branch remote": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "remote.pushDefault": "upstream", "branch.trunk.remote": "origin" }),
    calls: ["git push"],
  },
  "a clone whose longest matching rewrite turns a shorthand into the upstream": {
    make: (t) => configured(t, { origin: OWN_URL }, { "url.https://github.com/alex/.insteadOf": "me:", "url.https://github.com/ctxr-dev/calmer.insteadOf": "me:calmer" }),
    calls: [`git push me:calmer ${REFSPEC}`],
  },
  "a clone whose url rewrite turns a shorthand into the upstream": {
    make: (t) => configured(t, { origin: OWN_URL }, { "url.https://github.com/ctxr-dev/.insteadOf": "up:" }),
    calls: [`git push up:calmer ${REFSPEC}`],
  },
  "a clone whose push rewrite sends a fork address to the upstream": {
    make: (t) => configured(t, { origin: OWN_URL }, { "url.https://github.com/ctxr-dev/.pushInsteadOf": "https://github.com/alex/" }),
    calls: [`git push https://github.com/alex/calmer.git ${REFSPEC}`],
  },
  "a clone whose push names its remote with a variable": {
    make: (t) => cloneOf(t, { origin: OWN_URL }),
    calls: [`git push "$UP" ${REFSPEC}`],
  },
});

const TO_OTHERS = Object.freeze({
  "a fork pushed to its own origin": {
    make: (t) => cloneOf(t, { origin: OWN_URL, upstream: UPSTREAM_URL }),
    calls: [`git push origin ${REFSPEC}`, "git push", "git push -u origin HEAD", "git push --tags origin", "git push --follow-tags", "git push -o ci.skip origin HEAD", `git send-pack origin ${REFSPEC}`],
  },
  "a fork whose remote named upstream is another repository": {
    make: (t) => cloneOf(t, { origin: OWN_URL, upstream: THIRD_URL }),
    calls: [`git push upstream ${REFSPEC}`, `git push ${THIRD_URL} ${REFSPEC}`],
  },
  "a fork whose pushDefault is its own remote while the upstream is another remote": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "remote.pushDefault": "origin" }),
    calls: ["git push"],
  },
  "a fork that tracks the upstream branch and pushes to its own remote through pushDefault": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "remote.pushDefault": "origin", "branch.trunk.remote": "upstream" }),
    calls: ["git push"],
  },
  "a fork whose branch pushRemote is its own remote while pushDefault is the upstream": {
    make: (t) => configured(t, { origin: OWN_URL, upstream: UPSTREAM_URL }, { "remote.pushDefault": "upstream", "branch.trunk.pushRemote": "origin" }),
    calls: ["git push"],
  },
  "a clone whose push rewrite keeps an address on its own account while a general rewrite aims at the upstream": {
    make: (t) => configured(t, { origin: OWN_URL }, { "url.https://github.com/ctxr-dev/.insteadOf": "https://github.com/alex/", "url.https://github.com/alex/.pushInsteadOf": "https://github.com/alex/" }),
    calls: [`git push https://github.com/alex/calmer.git ${REFSPEC}`],
  },
  "a clone whose longest matching rewrite turns a shorthand into its own repository": {
    make: (t) => configured(t, { origin: OWN_URL }, { "url.https://github.com/ctxr-dev/.insteadOf": "me:", "url.https://github.com/alex/private-app.insteadOf": "me:calmer" }),
    calls: [`git push me:calmer ${REFSPEC}`],
  },
  "a clone whose url rewrite stays on its own repository": {
    make: (t) => configured(t, { origin: OWN_URL }, { "url.https://github.com/alex/.insteadOf": "me:" }),
    calls: [`git push me:private-app ${REFSPEC}`],
  },
  "a clone whose remote is a folder on the disk": {
    make: (t) => cloneOf(t, { origin: join(tmpDir(t, "bare-"), "remote.git") }),
    calls: [`git push origin ${REFSPEC}`, "git push"],
  },
});

test("a push whose destination is a repository with a push lock of Never is denied from a clone that reaches it", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: UPSTREAM_LAYER });
  const upstreamClone = cloneOf(t, { origin: UPSTREAM_URL });
  for (const caller of CALLERS) assert.equal((await judgeFrom(world, caller, `git push origin ${REFSPEC}`, upstreamClone)).d, "deny", `${caller.client}: the control from the clone of the upstream`);
  assert.deepEqual(await wrongVerdicts(world, TO_UPSTREAM, t, () => "deny"), []);
});

test("a push to a repository that is not the locked one stays allowed from the same clones", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: UPSTREAM_LAYER });
  assert.deepEqual(await wrongVerdicts(world, TO_OTHERS, t, () => "allow"), []);
});

test("a push that git -C aims at a clone is judged by the destination of the push", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: UPSTREAM_LAYER });
  const own = cloneOf(t, { origin: OWN_URL });
  const fork = cloneOf(t, { origin: OWN_URL, upstream: UPSTREAM_URL });
  for (const caller of CALLERS) {
    assert.equal((await judgeFrom(world, caller, `git -C ${fork} push upstream ${REFSPEC}`, own)).d, "deny", `${caller.client}: to the upstream`);
    assert.equal((await judgeFrom(world, caller, `git -C ${fork} push origin ${REFSPEC}`, own)).d, "allow", `${caller.client}: to the origin`);
  }
});

test("a push to the upstream asks when the user has no layer for it, and Codex and OMP deny it", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const reaching = {
    "a fork with a remote named upstream": TO_UPSTREAM["a fork whose remote named upstream is the upstream"],
    "a clone whose origin is the upstream": { make: (u) => cloneOf(u, { origin: UPSTREAM_URL }), calls: [`git push origin ${REFSPEC}`, "git push"] },
    "a clone whose push names its remote with a variable": TO_UPSTREAM["a clone whose push names its remote with a variable"],
  };
  assert.deepEqual(await wrongVerdicts(world, reaching, t, (caller) => ASKED[caller.client]), []);
  assert.deepEqual(await wrongVerdicts(world, TO_OTHERS, t, () => "allow"), []);
});

test("a push read that the exec port refuses is judged like the push to the origin", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: UPSTREAM_LAYER });
  const fork = cloneOf(t, { origin: OWN_URL, upstream: UPSTREAM_URL });
  const exec = { ...world.env.exec, run: () => { throw new ExecRefused("there is no recorded git: run calmer doctor"); } };
  for (const caller of CALLERS) {
    const viaUpstream = await judgeFrom(world, caller, `git push upstream ${REFSPEC}`, fork, { exec });
    const viaOrigin = await judgeFrom(world, caller, `git push origin ${REFSPEC}`, fork, { exec });
    assert.equal(viaUpstream.d, viaOrigin.d, caller.client);
  }
});

test("a push that redirects its destination with --repo, a folder variable or --git-dir is refused on every client", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: UPSTREAM_LAYER });
  const own = cloneOf(t, { origin: OWN_URL });
  const fork = cloneOf(t, { origin: OWN_URL, upstream: UPSTREAM_URL });
  const redirected = [
    [fork, "git push --repo=upstream"],
    [fork, "git push --repo upstream"],
    [fork, `git push --repo=${UPSTREAM_URL}`],
    [own, `GIT_DIR=${fork}/.git git push upstream ${REFSPEC}`],
    [own, `env GIT_WORK_TREE=${fork} git push upstream ${REFSPEC}`],
    [own, `git --git-dir=${fork}/.git push upstream ${REFSPEC}`],
  ];
  for (const caller of CALLERS) for (const [folder, text] of redirected) assert.equal((await judgeFrom(world, caller, text, folder)).d, "deny", `${caller.client}: ${text}`);
});
