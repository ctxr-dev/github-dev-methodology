import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { decideOutbound } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
import { fill, readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { DATA_DIR, tempDir } from "./helpers.mjs";

const texts = readCopy(DATA_DIR);
const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const decide = (command, dir, client = "claude") => decideOutbound({ client, call: { kind: "bash", command }, masker, texts, cwd: dir, env: {} });
const encoded = (text) => Buffer.from(text).toString("base64");
const CARRIER = new RegExp(`^${fill(texts.unresolvedCarrier, { source: "\u0000" }).split("\u0000").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^)]+")}$`);
const CLIENTS = ["claude", "codex", "omp"];
const SIGNATURES = { "a.gz": [0x1f, 0x8b, 0x08], "a.zip": [0x50, 0x4b, 0x03, 0x04], "a.xz": [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00], "a.zst": [0x28, 0xb5, 0x2f, 0xfd], "a.bz2": [0x42, 0x5a, 0x68], "a.7z": [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] };

function folder() {
  const dir = tempDir("routes");
  writeFileSync(join(dir, "t.txt"), `line ${SEED}\n`);
  writeFileSync(join(dir, "clean.txt"), "clean\n");
  writeFileSync(join(dir, ".env"), `TOKEN=${SEED}\n`);
  mkdirSync(join(dir, "sub"));
  mkdirSync(join(dir, "dist"));
  for (const [name, bytes] of Object.entries(SIGNATURES)) writeFileSync(join(dir, name), Buffer.from([...bytes, 1, 2, 3, 4]));
  return dir;
}

test("C93: a body that cannot be read asks with the unresolved-carrier reason on every send, and a readable one is classified as before", async () => {
  const dir = folder();
  for (const command of ["gh pr comment 5 -F /nonexistent", "gh pr comment 5 -F sub", "gh pr comment 5 --body-file -", "gh pr comment 5 --body @-"]) {
    const result = await decide(command, dir);
    assert.equal(result.decision, "ask", command);
    assert.match(result.reason, CARRIER, command);
  }
  assert.equal((await decide("gh pr comment 5 -F clean.txt", dir)).decision, "allow");
  assert.equal((await decide("gh pr comment 5 -F t.txt", dir)).decision, "deny");
});

test("C107: text from standard input, a non-regular file or an unreadable path asks, and a stale regular file is read as it is", async () => {
  const dir = folder();
  const fifo = spawnSync("mkfifo", [join(dir, "pipe")]);
  assert.equal(fifo.status, 0);
  const asks = ["gh issue comment 5 -F -", "gh issue comment 5 --body-file -", "gh issue comment 5 --body @-", "gh issue comment 5 -F /dev/stdin", "gh issue comment 5 -F pipe", "gh issue comment 5 -F sub", "gh issue comment 5 -F missing.txt"];
  for (const command of asks) assert.equal((await decide(command, dir)).decision, "ask", command);
  const old = new Date("2001-01-01T00:00:00Z");
  utimesSync(join(dir, "t.txt"), old, old);
  assert.equal((await decide("gh issue comment 5 -F t.txt", dir)).decision, "deny");
});

test("C107 and C164: file operands of release and gist commands are class-1 sends and a seeded token is denied", async () => {
  const dir = folder();
  const denied = ["gh gist create t.txt", "gh release upload v1.2.0 t.txt", "gh release create v1.2.0 t.txt", "gh gist edit abc123 --add t.txt", "gh gist create .env", "gh gist edit abc123 --add .env", "gh release create v1.2.0 dist/a.txt t.txt"];
  for (const command of denied) assert.equal((await decide(command, dir)).decision, "deny", command);
  for (const command of ["gh gist create clean.txt", "gh release upload v1.2.0 clean.txt", "gh gist edit abc123 --add clean.txt"]) assert.equal((await decide(command, dir)).decision, "allow", command);
});

test("C164: a glob operand and a file that starts with an archive signature are an unresolved carrier, also when the archive holds only .env", async () => {
  const dir = folder();
  assert.equal((await decide("gh release create v1.2.0 dist/*.zip", dir)).decision, "ask");
  writeFileSync(join(dir, "star*.txt"), "clean\n");
  assert.equal((await decide("gh gist create star*.txt", dir)).decision, "ask");
  for (const name of Object.keys(SIGNATURES)) {
    for (const command of [`gh gist create ${name}`, `gh release upload v1.2.0 ${name}`]) {
      const result = await decide(command, dir);
      assert.equal(result.decision, "ask", command);
      assert.match(result.reason, CARRIER, command);
      assert.ok(result.reason.includes("compressed"), command);
    }
  }
});

test("C165: every text flag of a release or gist command is scanned as class-1 text", async () => {
  const dir = folder();
  const flags = ["--notes", "-n", "--title", "-t", "--notes=", "--title="];
  for (const flag of flags) {
    const command = flag.endsWith("=") ? `gh release create v1 ${flag}"x ${SEED}"` : `gh release create v1 ${flag} "x ${SEED}"`;
    assert.equal((await decide(command, dir)).decision, "deny", flag);
  }
  assert.equal((await decide("gh release create v1 --notes-file t.txt", dir)).decision, "deny");
  assert.equal((await decide(`gh gist create --desc "${SEED}" clean.txt`, dir)).decision, "deny");
  assert.equal((await decide('gh release create v1 -n "clean notes" -t "clean title"', dir)).decision, "allow");
});

test("C110: base64 content fields of a REST PUT and of the GraphQL createCommitOnBranch additions are decoded and a seeded token is denied", async () => {
  const dir = folder();
  const rest = `gh api -X PUT repos/o/r/contents/a.txt -f message=m -f content=${encoded(`f ${SEED}`)}`;
  const query = (body) => `gh api graphql -f query='mutation { createCommitOnBranch(input: { branch: {repositoryNameWithOwner: "o/r", branchName: "b"}, message: {headline: "m"}, expectedHeadOid: "abc", fileChanges: { additions: [{ path: "a.txt", contents: "${encoded(body)}" }] } }) { commit { oid } } }'`;
  assert.equal((await decide(rest, dir)).decision, "deny");
  assert.equal((await decide(query(`f ${SEED}`), dir)).decision, "deny");
  assert.equal((await decide(query("clean file"), dir)).decision, "allow");
});

test("C115: a send over the cap is denied with the too-large reason on every client and never asks", async () => {
  const dir = folder();
  writeFileSync(join(dir, "five.txt"), "y".repeat(5 * 1024 * 1024));
  for (const client of CLIENTS) {
    const result = await decide("gh issue comment 5 --body-file five.txt", dir, client);
    assert.deepEqual([result.decision, result.reason], ["deny", texts.tooLargeReason]);
  }
});

test("C223: a deciding field that cannot be read is denied on every client with the sentence of its kind and none of the query", async () => {
  const dir = folder();
  writeFileSync(join(dir, "huge.graphql"), "q".repeat(1024 * 1024 + 1));
  const hidden = ['gh api graphql -F "query=$Q"', 'gh api graphql -f "query=$Q"', 'gh api repos/o/r/pulls/5/reviews -F "event=$E"', 'gh api -X PATCH repos/o/r/rulesets/9 -F "enforcement=$E"'];
  const unreadable = ["gh api graphql -F query=@/nonexistent", "gh api graphql -F query=@-", "gh api graphql -F query=@sub", "gh api repos/o/r/pulls/5/reviews -F event=@- < /tmp/e", "gh api -X PUT repos/o/r/rulesets/9 -F enforcement=@-"];
  for (const client of CLIENTS) {
    for (const command of [...hidden, ...unreadable, "gh api graphql -F query=@huge.graphql"]) {
      const result = await decide(command, dir, client);
      assert.equal(result.decision, "deny", `${client}: ${command}`);
      assert.ok(!result.reason.includes("mutation"), command);
    }
  }
  assert.equal((await decide("gh api repos/o/r/pulls/5/reviews -f event=COMMENT", dir)).decision, "allow");
});
