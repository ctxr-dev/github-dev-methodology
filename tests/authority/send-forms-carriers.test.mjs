import assert from "node:assert/strict";
import { test } from "node:test";
import { guard } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-store.mjs";
import { checkSendForms } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-checks.mjs";
import { matchSendForm } from "../../plugins/calmer/skills/calmer/scripts/core/authority/send-forms.mjs";
import { CLIENTS, asked, sendOf, shellText } from "./lib/send-kit.mjs";

const URL = "https://example.com/up";
const idOf = (words) => matchSendForm(words, guard().sendForms.forms)?.id ?? null;
const git = (verb, ...rest) => ["git", verb, ...rest];

async function scannedAs(words, id) {
  for (const client of CLIENTS) {
    const { requests } = await sendOf(shellText(words), { client });
    const wanted = requests.filter((request) => request.id === id);
    assert.deepEqual(asked(wanted), [{ class: id.startsWith("git-") ? "local" : "network", id }], `${client.name}: ${shellText(words)}`);
  }
}

async function neverScanned(words, id) {
  for (const client of CLIENTS) {
    const { requests } = await sendOf(shellText(words), { client });
    assert.deepEqual(requests.filter((request) => request.id === id), [], `${client.name}: ${shellText(words)}`);
  }
}

const CURL_CARRIERS = [
  ["-u", "user:pw"],
  ["--user", "user:pw"],
  ["-uuser:pw"],
  ["-su", "user:pw"],
  ["-U", "user:pw"],
  ["--proxy-user", "user:pw"],
  ["--oauth2-bearer", "tok"],
  ["-H", "@h.txt"],
  ["--header", "@h.txt"],
  ["-H@h.txt"],
  ["--url-query", "name@t.txt"],
  ["--url-query", "name=value"],
  ["--url-query", "+raw"],
  ["--variable", "name@t.txt"],
  ["--variable", "%FROM_ENV"],
  ["--variable", "name=value", "--expand-url", "https://example.com/{{name}}"],
  ["--expand-data", "{{name}}"],
  ["--expand-form", "f={{name}}"],
  ["--expand-header", "Authorization: Bearer {{name}}"],
  ["--expand-json", "{{name}}"],
  ["--form-string", "f=v"],
  ["--data-urlencode", "f=v"],
  ["-b", "a=b"],
  ["--cookie", "a=b"],
  ["-bcookies.txt"],
];

const CURL_PLAIN = [
  ["--user-agent", "x"],
  ["-A", "x"],
  ["-H", "Accept: application/json"],
  ["--header", "Accept: x"],
  ["--expand-output", "{{name}}.out"],
  ["--cookie-jar", "jar.txt"],
  ["-c", "jar.txt"],
  ["-o", "out.txt"],
  ["--user-agent=-u"],
];

const CURL_REJECTED_BY_CURL = [
  ["--use", "user:pw"],
  ["--dat", "x"],
  ["--data-b", "x"],
  ["--data-bin", "x"],
  ["--oauth2", "tok"],
  ["--url-q", "a=b"],
  ["--vari", "a=b"],
  ["--cook", "a=b"],
  ["--prox-user", "u:p"],
  ["--head", "@h.txt"],
  ["--form-str", "f=v"],
  ["--DATA", "x"],
];

test("every curl option that carries data or a credential is scanned as a network send on every client", async () => {
  for (const options of CURL_CARRIERS) {
    const words = ["curl", ...options, URL];
    assert.equal(idOf(words), "curl-payload", shellText(words));
    await scannedAs(words, "curl-payload");
  }
});

test("curl options that carry nothing stay unscanned", async () => {
  for (const options of CURL_PLAIN) {
    const words = ["curl", ...options, URL];
    assert.equal(idOf(words), null, shellText(words));
    await neverScanned(words, "curl-payload");
  }
});

test("a curl abbreviation is read as nothing, because curl 8.6 and later accepts exact option names only", async () => {
  for (const options of CURL_REJECTED_BY_CURL) {
    const words = ["curl", ...options, URL];
    assert.equal(idOf(words), null, shellText(words));
    await neverScanned(words, "curl-payload");
  }
});

const WGET_CARRIERS = [
  ["--post-data", "a=b"],
  ["--post-data=a=b"],
  ["--post-file=t.txt"],
  ["--body-data=a=b"],
  ["--body-file=t.txt"],
  ["--post-d=a=b"],
  ["--post-f=t.txt"],
  ["--body-d=a=b"],
  ["--body-f=t.txt"],
  ["--header", "Authorization: Bearer x"],
  ["--header=Cookie: a=b"],
  ["--hea=Authorization: Bearer x"],
  ["--hea", "Authorization: Bearer x"],
  ["--user", "bob"],
  ["--user=bob"],
  ["--password=pw"],
  ["--password", "pw"],
  ["--passw=pw"],
  ["--http-user=bob"],
  ["--http-u=bob"],
  ["--http-password=pw"],
  ["--http-passwo=pw"],
  ["--http-passwd=pw"],
  ["--proxy-user=bob"],
  ["--proxy-password=pw"],
  ["--proxy-passwd=pw"],
  ["--ftp-user=bob"],
  ["--ftp-password=pw"],
  ["--load-cookies", "c.txt"],
  ["--load-c=c.txt"],
];

const WGET_PLAIN = [
  ["-O", "out"],
  ["--output-document=out"],
  ["--header", "Accept: x"],
  ["--hea=Accept: x"],
  ["--user-agent=x"],
  ["--user-a=x"],
  ["--no-check-certificate"],
  ["--save-cookies", "c.txt"],
  ["--spider"],
];

const WGET_AMBIGUOUS = [
  ["--pass=pw"],
  ["--us=bob"],
  ["--http-passw=pw"],
  ["--pos=a=b"],
  ["--bod=a=b"],
  ["--he=Authorization: x"],
  ["--prox=x"],
];

test("every wget option that carries data or a credential, spelled in full or as a unique prefix, is scanned as a network send on every client", async () => {
  for (const options of WGET_CARRIERS) {
    const words = ["wget", ...options, URL];
    assert.equal(idOf(words), "wget-payload", shellText(words));
    await scannedAs(words, "wget-payload");
  }
});

test("wget options that carry nothing stay unscanned", async () => {
  for (const options of WGET_PLAIN) {
    const words = ["wget", ...options, URL];
    assert.equal(idOf(words), null, shellText(words));
    await neverScanned(words, "wget-payload");
  }
});

test("an ambiguous wget prefix is read as nothing, because wget refuses to run it", async () => {
  for (const options of WGET_AMBIGUOUS) {
    const words = ["wget", ...options, URL];
    assert.equal(idOf(words), null, shellText(words));
    await neverScanned(words, "wget-payload");
  }
});

test("a wget prefix after a double dash is an operand and never an option", () => {
  assert.equal(idOf(["wget", "--", "--post-f=t.txt"]), null);
  assert.equal(idOf(["wget", "--post-f=t.txt", "--", URL]), "wget-payload");
});

const GIT_ABBREVIATED = [
  git("commit", "--mes=fix: x"),
  git("commit", "--mess", "fix: x"),
  git("commit", "--messa=fix: x"),
  git("commit", "--fil", "msg.txt"),
  git("commit", "--fil=msg.txt"),
  git("commit", "--am", "--mes=fix: x"),
  git("tag", "--mes=v1", "v1"),
  git("tag", "--mess", "v1", "v1"),
  git("tag", "--fil=notes.txt", "v1"),
  git("tag", "-a", "--fil", "notes.txt", "v1"),
];

const GIT_PLAIN = [
  git("commit", "--am"),
  git("commit", "--amend", "--no-edit"),
  git("commit", "--no-ed"),
  git("commit", "--aut=x"),
  git("tag", "--li"),
  git("tag", "--del", "v1"),
];

test("git commit and git tag read a unique prefix of --message and --file as the full option", async () => {
  for (const words of GIT_ABBREVIATED) {
    const form = `git-${words[1]}-message`;
    assert.equal(idOf(words), form, shellText(words));
    await scannedAs(words, form);
  }
});

test("git options that are not a message source stay unscanned", () => {
  for (const words of GIT_PLAIN) assert.equal(idOf(words), null, shellText(words));
});

test("a wget or git prefix inside a compound call makes the call a refused compound send", async () => {
  const texts = ["cd /tmp && wget -q --body-d=x https://example.com", "cd /tmp && git commit --mes=y", "echo hi; wget --post-f=t.txt https://example.com"];
  for (const client of CLIENTS) {
    for (const text of texts) {
      const { result, requests } = await sendOf(text, { client });
      assert.equal(result.decision, "deny", `${client.name}: ${text}`);
      assert.equal(result.rule, "one-simple-command", `${client.name}: ${text}`);
      assert.deepEqual(requests, [], `${client.name}: ${text}`);
    }
  }
});

test("the data check reports a form whose long-name rule is not curl, git or wget", () => {
  const data = structuredClone(guard().sendForms);
  assert.deepEqual(checkSendForms(data), []);
  data.forms.find((form) => form.id === "wget-payload").longNames = "abbreviation";
  assert.ok(checkSendForms(data).includes("send-forms.json: the form wget-payload has the unknown long-name rule abbreviation"));
});
