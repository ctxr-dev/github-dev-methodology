import assert from "node:assert/strict";
import { test } from "node:test";
import { guard } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-store.mjs";
import { matchSendForm } from "../../plugins/calmer/skills/calmer/scripts/core/authority/send-forms.mjs";

const forms = () => guard().sendForms.forms;
const READ_ONLY_VERBS = ["ls", "lsd", "lsl", "lsjson", "size", "about", "version"];

const BUCKET_SENDS = [
  ["rclone", "bisync", "f", "r:b"],
  ["rclone", "mkdir", "r:b"],
  ["rclone", "touch", "r:b"],
  ["rclone", "purge", "r:b"],
  ["rclone", "lsf", "--header", "X: v", "r:b"],
  ["rclone", "rc", "--rc-pass", "p", "core/stats"],
  ["rclone", "--some-new-flag", "4", "ls", "r:"],
  ["rclone", "--config", "c", "mkdir", "r:b"],
  ["rclone", "--some-new-flag", "4", "copy", "f", "r:b"],
  ["gsutil", "setmeta", "-h", "k:v", "gs://b/o"],
  ["gsutil", "mb", "gs://b"],
  ["gsutil", "compose", "gs://b/a", "gs://b/c"],
  ["gsutil", "-m", "rm", "gs://b/o"],
  ["gsutil", "-h", "X: v", "setmeta", "-h", "k:v", "gs://b/o"],
];

const OTHER_SENDS = [
  ["openssl", "s_time", "-connect", "h:443", "-www", "/p"],
  ["aws", "sns", "publish", "--message", "m"],
  ["aws", "--profile", "p", "sqs", "send-message", "--message-body", "m"],
  ["aws", "sqs", "send-message-batch", "--entries", "e"],
  ["docker", "login", "-u", "u", "-p", "p", "h"],
  ["docker", "--context", "x", "login", "h"],
  ["podman", "login", "h"],
];

const NOT_SENDS = [
  ...READ_ONLY_VERBS.map((verb) => ["rclone", verb, "r:b"]),
  ...READ_ONLY_VERBS.map((verb) => ["gsutil", verb, "gs://b"]),
  ["aws", "sns", "list-topics"],
  ["aws", "sqs", "receive-message", "--queue-url", "q"],
  ["docker", "logout"],
  ["docker", "ps"],
  ["openssl", "x509", "-in", "c"],
];

test("every call of rclone and gsutil whose verb is not a read-only verb is read as a send of the class network", () => {
  for (const words of BUCKET_SENDS) assert.equal(matchSendForm(words, forms())?.class, "network", words.join(" "));
});

test("openssl s_time, aws sns publish, aws sqs send-message and send-message-batch, and docker and podman login are read as sends of the class network", () => {
  for (const words of OTHER_SENDS) assert.equal(matchSendForm(words, forms())?.class, "network", words.join(" "));
});

test("the read-only verbs of rclone and gsutil and the neighbours of the other new rows are not sends", () => {
  for (const words of NOT_SENDS) assert.equal(matchSendForm(words, forms()), null, words.join(" "));
});
