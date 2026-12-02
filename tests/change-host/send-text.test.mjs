import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { reduceGraphql, reduceRest } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/dump.mjs";
import { operations } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { PATHS, REPO } from "../tools/classify-operations.mjs";

const dump = JSON.parse(readFileSync(join(REPO, PATHS.dump), "utf8"));
const NO_USER_TEXT = Object.freeze({});

const keyOf = (form, op) => (form === "graphql" ? op.name : `${op.method} ${op.route}`);
const rowOf = (form, key) => operations().find((row) => row.form === form && (form === "graphql" ? row.name : `${row.method} ${row.route}`) === key);
const textOfGraphql = (sdl, name) => reduceGraphql(sdl).find((op) => op.name === name).text;
const textOfRest = (spec, route) => reduceRest(spec).find((op) => op.route === route).text;
const json = (schema) => ({ requestBody: { content: { "application/json": { schema } } } });

const SDL = `
type Mutation {
  createCheckRun(input: CreateCheckRunInput!): CreateCheckRunPayload
  addReaction(input: AddReactionInput!): AddReactionPayload
  createThing(input: CreateThingInput!): CreateThingPayload
  nest(input: NestInput!): NestPayload
}
input CreateCheckRunInput { name: String! output: CheckRunOutput actions: [CheckRunAction!] clientMutationId: String }
input CheckRunOutput { title: String! summary: String! annotations: [CheckRunAnnotation!] }
input CheckRunAnnotation { message: String! path: String! }
input CheckRunAction { description: String! label: String! }
enum ReactionContent { HEART THUMBS_UP }
input AddReactionInput { content: ReactionContent! subjectId: ID! }
input CreateThingInput { message: CommitMessage! count: Int! body: String }
input CommitMessage { headline: String! body: String }
input NestInput { body: String child: NestInput }
`;

const SPEC = {
  paths: {
    "/repos/{owner}/{repo}/check-runs": { post: json({ type: "object", properties: { name: { type: "string" }, output: { type: "object", properties: { summary: { type: "string" }, annotations: { type: "array", items: { type: "object", properties: { message: { type: "string" } } } } } } } }) },
    "/repos/{owner}/{repo}/dispatches": { post: json({ type: "object", properties: { event_type: { type: "string" }, client_payload: { type: "object", additionalProperties: true } } }) },
    "/gists": { post: json({ type: "object", properties: { files: { type: "object", additionalProperties: { type: "object", properties: { content: { type: "string" } } } } } }) },
    "/repos/{owner}/{repo}/security-advisories": { post: json({ $ref: "#/components/schemas/advisory" }) },
    "/repos/{owner}/{repo}/issues/{issue_number}/reactions": { post: json({ type: "object", properties: { content: { type: "string", enum: ["+1", "heart"] } } }) },
    "/markdown/raw": { post: { requestBody: { content: { "text/plain": { schema: { type: "string" } } } } } },
    "/loop": { post: json({ $ref: "#/components/schemas/node" }) },
    "/repos/{owner}/{repo}/labels": { post: json({ type: "object", properties: { name: { type: "string" }, color: { type: "string" } } }) },
  },
  components: {
    schemas: {
      advisory: { type: "object", properties: { summary: { type: "string" }, description: { type: "string" } } },
      node: { type: "object", properties: { body: { type: "string" }, child: { $ref: "#/components/schemas/node" } } },
    },
  },
};

test("a text field nested in an input object or a list is found in a GraphQL mutation, and an enum and a loop are not text", () => {
  assert.deepEqual(textOfGraphql(SDL, "createCheckRun"), ["actions.[].description", "output.annotations.[].message", "output.summary", "output.title"]);
  assert.deepEqual(textOfGraphql(SDL, "addReaction"), []);
  assert.deepEqual(textOfGraphql(SDL, "createThing"), ["body", "message.body", "message.headline"]);
  assert.deepEqual(textOfGraphql(SDL, "nest"), ["body"]);
});

test("a text field nested in a REST body, behind a $ref, in a free-form map or in a raw body is found, and an enum and a loop are not text", () => {
  assert.deepEqual(textOfRest(SPEC, "/repos/{owner}/{repo}/check-runs"), ["output.annotations.[].message", "output.summary"]);
  assert.deepEqual(textOfRest(SPEC, "/repos/{owner}/{repo}/dispatches"), ["client_payload"]);
  assert.deepEqual(textOfRest(SPEC, "/gists"), ["files.{*}.content"]);
  assert.deepEqual(textOfRest(SPEC, "/repos/{owner}/{repo}/security-advisories"), ["description", "summary"]);
  assert.deepEqual(textOfRest(SPEC, "/repos/{owner}/{repo}/issues/{issue_number}/reactions"), []);
  assert.deepEqual(textOfRest(SPEC, "/markdown/raw"), ["$body"]);
  assert.deepEqual(textOfRest(SPEC, "/loop"), ["body"]);
  assert.deepEqual(textOfRest(SPEC, "/repos/{owner}/{repo}/labels"), []);
});

test("the committed dump sees the free text that sits below the top level of the operations the secrets review named", () => {
  const seen = (form, key) => (form === "graphql" ? dump.graphql.find((op) => op.name === key) : dump.rest.find((op) => `${op.method} ${op.route}` === key)).text;
  const named = [
    ["graphql", "createCheckRun", "output.summary"],
    ["graphql", "updateCheckRun", "output.summary"],
    ["graphql", "createProjectV2StatusUpdate", "body"],
    ["rest", "POST /repos/{owner}/{repo}/check-runs", "output.summary"],
    ["rest", "PATCH /repos/{owner}/{repo}/check-runs/{check_run_id}", "output.summary"],
    ["rest", "POST /repos/{owner}/{repo}/dispatches", "client_payload"],
    ["rest", "POST /repos/{owner}/{repo}/code-scanning/sarifs", "sarif"],
    ["rest", "POST /repos/{owner}/{repo}/dependency-graph/snapshots", "metadata"],
    ["rest", "POST /repos/{owner}/{repo}/git/trees", "tree.[].content"],
    ["rest", "POST /repos/{owner}/{repo}/git/blobs", "content"],
    ["rest", "POST /gists", "files.{*}.content"],
    ["rest", "PATCH /gists/{gist_id}", "files.{*}.content"],
    ["rest", "POST /repos/{owner}/{repo}/security-advisories", "summary"],
  ];
  for (const [form, key, field] of named) assert.ok(seen(form, key).includes(field), `${form} ${key} should show ${field}`);
});

test("every operation with a free-text field is a send, unless its row gives a justified reason that it sends no user text", () => {
  const unscanned = [];
  for (const [form, ops] of [["graphql", dump.graphql], ["rest", dump.rest]]) {
    for (const op of ops.filter((entry) => entry.text.length > 0)) {
      const row = rowOf(form, keyOf(form, op));
      if (row?.send !== true && !(row?.id in NO_USER_TEXT)) unscanned.push(`${form} ${keyOf(form, op)} (${op.text.join(", ")}) is ${row?.class ?? "missing"}`);
    }
  }
  assert.deepEqual(unscanned, []);
});

test("a row that claims it sends no user text is on the justified list and still names a text field of the dump", () => {
  const claimed = operations().filter((row) => row.noSend !== undefined).map((row) => row.id).sort();
  assert.deepEqual(claimed, Object.keys(NO_USER_TEXT).sort());
  for (const [id, reason] of Object.entries(NO_USER_TEXT)) {
    assert.ok(reason.length > 0, id);
    assert.ok(operations().some((row) => row.id === id && typeof row.noSend === "string"), id);
  }
});
