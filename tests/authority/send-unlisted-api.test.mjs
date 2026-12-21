import assert from "node:assert/strict";
import { test } from "node:test";
import { asked, sendOf } from "./lib/send-kit.mjs";

const UNLISTED = [{ class: "gh-api", id: "rest-unlisted-write" }];
const CARRIER = [{ class: "mcp", id: "credential-carrier" }];

test("a gh api write to a route that no row names is a gh-api send segment when it carries a field or an input", async () => {
  const texts = [
    "gh api repositories/1234/issues/7/comments -f body=hi",
    "gh api repositories/1234/issues/7/comments -F body=hi",
    "gh api repositories/1234/issues/7/comments --raw-field body=hi",
    "gh api -X PATCH repositories/1234/issues/7 -f title=hi",
    "gh api repositories/1234/issues/7/comments --input body.json",
    "gh api orgs/acme/repos -f name=hi",
  ];
  for (const text of texts) assert.deepEqual(asked((await sendOf(text)).requests), [...UNLISTED, ...CARRIER], text);
});

test("a gh api call that reads, or writes with no field and no input, or names a row, never gets the unlisted send row", async () => {
  const texts = [
    "gh api repositories/1234/issues/7",
    "gh api repositories/1234/issues/7 --jq .title",
    "gh api -X DELETE repositories/1234/issues/7",
    "gh api user",
  ];
  for (const text of texts) assert.deepEqual(asked((await sendOf(text)).requests), CARRIER, text);
  assert.deepEqual(asked((await sendOf("gh api repos/o/r/issues/5/comments -f body=hi")).requests), [{ class: "gh-api", id: "rest-issue-comment" }, ...CARRIER]);
  assert.deepEqual(asked((await sendOf("gh api graphql -f query='mutation { addComment(input: {}) { clientMutationId } }'")).requests), [{ class: "gh-api", id: "gql-addComment" }, ...CARRIER]);
});
