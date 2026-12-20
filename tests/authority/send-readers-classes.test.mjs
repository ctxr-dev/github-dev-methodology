import assert from "node:assert/strict";
import { test } from "node:test";
import { guard } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-store.mjs";
import { matchSendForm, unlocatedVerb } from "../../plugins/calmer/skills/calmer/scripts/core/authority/send-forms.mjs";

const forms = () => guard().sendForms.forms;

const SENDS = [
  [["socat", "-", "TCP:h:80"], "network"],
  [["telnet", "h", "23"], "network"],
  [["http", "POST", "https://h/x", "k=v"], "network"],
  [["https", "h/x"], "network"],
  [["httpie", "POST", "https://h/x"], "network"],
  [["aria2c", "--header", "X: v", "https://h/f"], "network"],
  [["mail", "-s", "s", "a@b.c"], "network"],
  [["mailx", "a@b.c"], "network"],
  [["sendmail", "-f", "a@b.c", "d@e.f"], "network"],
  [["openssl", "s_client", "-connect", "h:443"], "network"],
  [["rclone", "copy", "f", "remote:b"], "network"],
  [["rclone", "copyurl", "https://h/x", "remote:b"], "network"],
  [["rclone", "--config", "c", "sync", "f", "remote:b"], "network"],
  [["gsutil", "-h", "X: v", "cp", "f", "gs://b/f"], "network"],
  [["aws", "s3api", "put-object", "--bucket", "b"], "publish"],
  [["aws", "--profile", "p", "ssm", "put-parameter", "--name", "n"], "publish"],
  [["pnpm", "-w", "publish"], "publish"],
  [["pnpm", "-r", "publish"], "publish"],
  [["yarn", "--cwd", "x", "publish"], "publish"],
];

const NOT_SENDS = [
  ["openssl", "enc", "-aes-256-cbc"],
  ["rclone", "ls", "remote:"],
  ["gsutil", "ls", "gs://b"],
  ["aws", "ssm", "get-parameter", "--name", "n"],
  ["pnpm", "-w", "install"],
  ["mailq"],
  ["telnetd"],
];

const UNLOCATED = [
  ["npm", "--some-new-flag", "value", "pub"],
  ["npm", "--another=1", "run", "build"],
  ["npm", "-v"],
  ["pnpm", "--some-new-flag", "x", "publish"],
  ["rclone", "--some-new-flag", "4", "copy", "f", "r:b"],
  ["npm", "--prefix", "publish", "install"],
];

const LOCATED_OR_PLAIN = [
  ["npm", "install", "left-pad"],
  ["docker", "--some-new-flag", "push", "img"],
  ["cargo", "--some-new-flag", "publish"],
  ["npm", "run", "publish"],
  ["npm", "-w", "a", "pub"],
  ["pnpm", "publish"],
  ["docker", "build", "."],
  ["cargo", "+nightly", "build"],
  ["curl", "https://h/x"],
  ["ls", "-l"],
];

test("every sender that the send table names is read as a send of its class", () => {
  for (const [words, kind] of SENDS) assert.equal(matchSendForm(words, forms())?.class, kind, words.join(" "));
});

test("a call of the same programs with a verb that sends nothing is not read as a send", () => {
  for (const words of NOT_SENDS) assert.equal(matchSendForm(words, forms()), null, words.join(" "));
});

test("an option that the table does not know before the verb of a publish or remote program leaves the verb unlocated", () => {
  for (const words of UNLOCATED) assert.equal(unlocatedVerb(words, forms()), true, words.join(" "));
});

test("a call whose verb is located, or whose program is not a publish program, is not unlocated", () => {
  for (const words of LOCATED_OR_PLAIN) assert.equal(unlocatedVerb(words, forms()), false, words.join(" "));
});
