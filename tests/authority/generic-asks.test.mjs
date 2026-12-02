import assert from "node:assert/strict";
import { test } from "node:test";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";
import { genericAskRows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/generic-asks.mjs";
import { gitPatterns } from "../../plugins/calmer/skills/calmer/scripts/core/authority/patterns-git.mjs";
import { contextOf, findingsOf, ports, withPermissions } from "./lib/decide-kit.mjs";

const asks = async (text, context = contextOf()) => (await findingsOf(genericAskRows, text, context)).map((entry) => entry.rule);
const rowsOf = (text, id) => genericAskRows.filter((row) => row.id === id).map((row) => unwrap(text, ports).units.map((unit) => row.match(unit, contextOf()))).flat();
const GITHUB = "https://api.github.com/repos/o/r/issues";

test("every ask row of the data asks on its positives and on no near miss", async () => {
  for (const entry of gitPatterns().asks) {
    for (const positive of entry.positives) assert.deepEqual(await asks(positive.join(" ")), [entry.id], positive.join(" "));
    for (const miss of entry.nearMisses) assert.deepEqual(await asks(miss.join(" ")), [], miss.join(" "));
  }
});

test("gh release and workflow run ask whatever scoped says, because the rows read no setting", async () => {
  const scoped = contextOf({ permissions: withPermissions("scoped") });
  assert.deepEqual(await asks("gh release create v1", scoped), ["ask-gh-release"]);
  assert.deepEqual(await asks("gh workflow run ci.yml", scoped), ["ask-gh-workflow-run"]);
  assert.deepEqual(await asks("gh release create v1", contextOf({ setUp: false, permissions: {} })), ["ask-gh-release"]);
});

test("a git config alias write asks in the legacy and the subcommand forms and a read does not", async () => {
  for (const text of ["git config alias.x 'push --force'", "git config --global alias.x status", "git config set alias.x status", "git config --unset alias.x", "git config unset alias.x", "git config --rename-section alias other", "git config --remove-section alias", "git -C ../x config alias.y log", "git config ALIAS.x status"]) assert.deepEqual(await asks(text), ["ask-git-alias"], text);
  for (const text of ["git config alias.x", "git config get alias.x", "git config --get alias.x", "git config list", "git config user.name x", "git config set user.name x", "git config --rename-section x y"]) assert.deepEqual(await asks(text), [], text);
});

test("a non-GET gh api call asks, a read passes and the method default follows the fields", async () => {
  for (const text of ["gh api -X POST repos/o/r/issues", "gh api --method DELETE repos/o/r/git/refs/heads/x", "gh api repos/o/r/issues -f title=x", "gh api repos/o/r/issues -F title=x", "gh api repos/o/r/issues --input body.json", "gh api -X PUT repos/o/r/subscription"]) assert.deepEqual(await asks(text), ["ask-unlisted-write"], text);
  for (const text of ["gh api repos/o/r/pulls/5", "gh api -X GET repos/o/r/issues -f state=open", "gh api repos/o/r/issues?state=all", "gh api -X HEAD repos/o/r", "gh pr view 5"]) assert.deepEqual(await asks(text), [], text);
  assert.deepEqual(await asks("gh api -X PUT repos/o/r/pulls/5/merge"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api -X PUT /repos/o/r/pulls/5/merge"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api -X PATCH repos/o/r/pulls/5 -f state=closed"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api -X PUT https://api.github.com/repos/o/r/pulls/5/merge"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api -X PUT https://ghe.example.com/api/v3/repos/o/r/pulls/5/merge"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api -X PUT 'HTTPS://ghe.example.com:8443/api/v3/repos/o/r/pulls/5/merge?x=1'"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api -X PUT 'repos/o/r/pulls/5/merge#note'"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api https://ghe.example.com/api/v3/repos/o/r/pulls/5"), []);
});

test("a graphql call with a body that is not inline asks, an inline read passes and an unnamed mutation asks", async () => {
  assert.deepEqual(await asks("gh api graphql -F query=@q.graphql"), ["ask-gh-graphql-body"]);
  assert.deepEqual(await asks("gh api graphql --input q.json"), ["ask-gh-graphql-body"]);
  assert.deepEqual(await asks("gh api graphql -f query=\"$Q\""), ["ask-gh-graphql-body"]);
  assert.deepEqual(await asks("gh api graphql -f query='query { viewer { login } }'"), []);
  assert.deepEqual(await asks("gh api graphql -f query='query($n: Int!) { repository(owner:\"o\", name:\"r\") { issue(number:$n) { title } } }' -F n=5"), []);
  assert.deepEqual(await asks("gh api graphql -f query='mutation { addStar(input:{starrableId:\"x\"}) { clientMutationId } }'"), ["ask-unlisted-write"]);
  assert.deepEqual(await asks("gh api graphql -f query='mutation { madeUpMutation(input:{}) { id } }'"), ["ask-unlisted-write"]);
  assert.deepEqual(await asks("gh api graphql -f query='mutation { mergePullRequest(input:{pullRequestId:\"x\"}) { clientMutationId } }'"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api https://ghe.example.com/api/graphql -f query='mutation { mergePullRequest(input:{pullRequestId:\"x\"}) { clientMutationId } }'"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api 'graphql#note' -f query='mutation { mergePullRequest(input:{pullRequestId:\"x\"}) { clientMutationId } }'"), ["ask-gh-api-write"]);
  assert.deepEqual(await asks("gh api https://ghe.example.com/api/graphql -f query='query { viewer { login } }'"), []);
  assert.deepEqual(await asks("gh api graphql -f query='mutation M { a: closePullRequest(input:{}) { id } b: madeUpMutation(input:{body:\"} {\"}) { id } }'"), ["ask-unlisted-write"]);
});

test("a raw GH_TOKEN and gh auth token ask", async () => {
  for (const text of ["GH_TOKEN=abc gh api user", "env GH_TOKEN=abc gh api user", "export GH_TOKEN=abc", "GH_TOKEN=abc ls"]) assert.ok((await asks(text)).includes("ask-raw-gh-token"), text);
  for (const text of ["echo hi", "GH_HOST=x gh api user", "GH_TOKENS=1 ls"]) assert.equal((await asks(text)).includes("ask-raw-gh-token"), false, text);
  assert.deepEqual(await asks("gh auth token"), ["ask-gh-auth-token"]);
});

test("curl, wget, http, python and node naming a GitHub API host ask with a non-GET method or a body, and a read passes", async () => {
  for (const text of [`curl -X POST ${GITHUB}`, `curl -XPOST ${GITHUB}`, `curl --request DELETE ${GITHUB}`, `curl -d '{}' ${GITHUB}`, `curl --data-binary @b.json ${GITHUB}`, `curl -sS -H 'x: y' -F a=b ${GITHUB}`, `wget --method=POST ${GITHUB}`, `wget --post-data=x ${GITHUB}`, `http POST ${GITHUB} title=x`, `http ${GITHUB} title=x`, `python3 -c "import requests; requests.post('${GITHUB}')"`, `node -e "fetch('${GITHUB}', {method: 'PATCH'})"`, `curl -X POST https://uploads.github.com/repos/o/r/releases/1/assets`]) assert.deepEqual(await asks(text), ["ask-github-api-tool"], text);
  for (const text of [`curl ${GITHUB}`, `curl -X GET ${GITHUB}`, `curl -H 'accept: x' ${GITHUB}`, "curl -X POST https://example.com/x", "curl -d x https://example.com", `wget ${GITHUB}`, `http ${GITHUB}`, `python3 -c "print(1)"`, `python3 -c "import requests; requests.get('${GITHUB}')"`, "ls"]) assert.deepEqual(await asks(text), [], text);
});

test("an ask names its action and never echoes the call", async () => {
  const found = await findingsOf(genericAskRows, "gh release create v1 --notes 'secret-sauce'");
  assert.equal(found.length, 1);
  assert.match(found[0].reason, /^ask-gh-release: Change a release\? .*Continue\?$/);
  assert.ok(!found[0].reason.includes("secret-sauce"));
});

test("one row per ask carries the rule id of the finding it returns", () => {
  const ids = genericAskRows.map((row) => row.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(rowsOf("ls", "ask-gh-release").map((value) => value ?? null), [null]);
});
