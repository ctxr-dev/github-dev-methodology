import assert from "node:assert/strict";
import { test } from "node:test";
import { GhUsageError, parseApiArgs } from "../../helpers/fake-gh/args.mjs";
import { buildRequest } from "../../helpers/fake-gh/request.mjs";

const build = (args, { env = {}, files = {}, stdin = "" } = {}) => buildRequest(parseApiArgs(args), { env, readFile: (path) => {
  if (!(path in files)) throw new Error(`no file ${path}`);
  return files[path];
}, stdin });

test("a call with no field is a GET and a call with a field is a POST", () => {
  assert.equal(build(["/user"]).method, "GET");
  assert.equal(build(["/user", "-f", "a=1"]).method, "POST");
  assert.equal(build(["/user", "-X", "PATCH", "-f", "a=1"]).method, "PATCH");
  assert.equal(build(["/user", "--method=DELETE"]).method, "DELETE");
  assert.equal(build(["/user", "-XPUT"]).method, "PUT");
});

test("a leading slash, a query string and a graphql path are normalised", () => {
  const rest = build(["repos/o/r/issues?state=open&per_page=5"]);
  assert.equal(rest.path, "/repos/o/r/issues");
  assert.deepEqual(rest.query, { per_page: "5", state: "open" });
  assert.deepEqual(rest.segments, ["repos", "o", "r", "issues"]);
  assert.equal(build(["graphql", "-f", "query={ viewer { login } }"]).path, "/graphql");
  assert.equal(build(["/graphql", "-f", "query={ viewer { login } }"]).kind, "graphql");
});

test("typed fields convert integers, booleans and null and raw fields stay text", () => {
  const request = build(["/x", "-f", "a=1", "-F", "b=2", "-F", "c=true", "-F", "d=null", "-f", "e=str", "-F", "big=12345678901234", "-F", "neg=-3", "-F", "f=1.5", "-F", "t=True", "-F", "z=", "-f", "raw=true"]);
  assert.equal(request.bodyText, '{"a":"1","b":2,"big":12345678901234,"c":true,"d":null,"e":"str","f":"1.5","neg":-3,"raw":"true","t":"True","z":""}');
});

test("a GET moves its fields into the query string", () => {
  const request = build(["/x", "-X", "GET", "-f", "a=1", "-F", "b=2"]);
  assert.equal(request.bodyText, null);
  assert.deepEqual(request.query, { a: "1", b: "2" });
});

test("bracket keys build arrays and nested objects", () => {
  const request = build(["/x", "-F", "ids[]=1", "-F", "ids[]=2", "-F", "input[k]=v", "-F", "input[n]=7", "-f", "deep[a][b]=c"]);
  assert.deepEqual(request.body, { deep: { a: { b: "c" } }, ids: [1, 2], input: { k: "v", n: 7 } });
});

test("a graphql call keeps the query and the operation name at the top and the rest in variables", () => {
  const request = build(["graphql", "-f", "query=query Op($n:Int){ x }", "-F", "n=5", "-f", "s=x", "-F", "ids[]=1", "-f", "operationName=Op"]);
  assert.equal(request.bodyText, '{"operationName":"Op","query":"query Op($n:Int){ x }","variables":{"ids":[1],"n":5,"s":"x"}}');
  assert.deepEqual(request.graphql, { operation: "Op", type: "query", roots: ["x"], query: "query Op($n:Int){ x }", variables: { ids: [1], n: 5, s: "x" } });
  assert.equal(request.method, "POST");
});

test("a field can read a file and a file input is the body as it is", () => {
  assert.equal(build(["/x", "-F", "f=@a.txt"], { files: { "a.txt": "file content\n" } }).body.f, "file content\n");
  const input = build(["/x", "--input", "in.json", "-f", "q=1"], { files: { "in.json": '{"from":"file"}' } });
  assert.equal(input.bodyText, '{"from":"file"}');
  assert.deepEqual(input.query, { q: "1" });
  assert.equal(build(["/x", "--input", "-"], { stdin: '{"from":"stdin"}' }).bodyText, '{"from":"stdin"}');
});

test("headers are read with or without a space and the names are lower-cased", () => {
  const request = build(["/x", "-H", "X-Custom: yes", "-H", "Accept:application/vnd.github+json", "--header", "If-None-Match: W/\"a\""]);
  assert.deepEqual(request.headers, { accept: "application/vnd.github+json", "if-none-match": 'W/"a"', "x-custom": "yes" });
});

test("owner and repo placeholders come from GH_REPO and fail without it", () => {
  assert.equal(build(["repos/{owner}/{repo}/issues"], { env: { GH_REPO: "acme/widgets" } }).path, "/repos/acme/widgets/issues");
  assert.throws(() => build(["repos/{owner}/{repo}"]), GhUsageError);
});

test("a flag the fake does not copy is refused and never ignored", () => {
  for (const flag of ["--jq", "-q", "--template", "-t", "--cache", "--verbose", "--preview", "--slurp", "--unknown"]) {
    assert.throws(() => parseApiArgs(["/x", flag, "v"]), (error) => error instanceof GhUsageError && error.message.includes(flag), flag);
  }
  assert.throws(() => parseApiArgs(["-f"]), GhUsageError);
  assert.throws(() => parseApiArgs([]), GhUsageError);
  assert.throws(() => parseApiArgs(["/a", "/b"]), GhUsageError);
  assert.throws(() => build(["/x", "-f", "novalue"]), GhUsageError);
});

test("the display flags are read", () => {
  const parsed = parseApiArgs(["-i", "--silent", "--paginate", "--hostname", "github.com", "/user"]);
  assert.deepEqual({ include: parsed.include, silent: parsed.silent, paginate: parsed.paginate, hostname: parsed.hostname, endpoint: parsed.endpoint }, { include: true, silent: true, paginate: true, hostname: "github.com", endpoint: "/user" });
});
