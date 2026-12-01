export const CONVENTIONAL_TYPES = Object.freeze(["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"]);
export const DISCLOSURE_LABEL = "ai";

const CONVENTIONAL = new RegExp(`^(?:${CONVENTIONAL_TYPES.join("|")})(?:\\([^()\\r\\n]+\\))?!?: \\S`);
const SIGNED_OFF = /^[ \t]*Signed-off-by:[ \t]*\S/im;
const ASSISTED_BY = /^[ \t]*Assisted-by:[ \t]*\S/im;
const AUTHORSHIP = /^#{1,6}[ \t]*Authorship[ \t]*$/im;
const MERGE_COMMIT = /^Merge /;

export const isConventional = (subject) => CONVENTIONAL.test(String(subject ?? ""));
const subjectOf = (message) => String(message ?? "").split("\n")[0];
const short = (sha) => String(sha).slice(0, 7);
const readOnly = (pull) => (pull.commitsComplete === false ? " (only the first commits were read)" : "");

export function titleFindings({ style, release, pull }) {
  const found = [];
  if ((style === "squash" || release === "on") && !isConventional(pull.title)) {
    found.push(`the title "${pull.title}" is not Conventional (type(scope): subject), which the ${release === "on" && style !== "squash" ? "release tool reads" : "squash merge style needs"}`);
  }
  if (style === "rebase") {
    for (const commit of pull.commits.filter((entry) => !MERGE_COMMIT.test(subjectOf(entry.message)) && !isConventional(subjectOf(entry.message)))) {
      found.push(`commit ${short(commit.sha)} "${subjectOf(commit.message)}" is not Conventional, which the rebase merge style needs${readOnly(pull)}`);
    }
  }
  return found;
}

export function releaseHints({ style, release }) {
  return release === "on" && style !== "squash" ? ["automatic releases are on: the one-commit merge style (squash) keeps what the release tool reads to the title"] : [];
}

export function signedOffFindings(pull) {
  const found = pull.commits.filter((commit) => SIGNED_OFF.test(String(commit.message ?? ""))).map((commit) => `commit ${short(commit.sha)} carries a Signed-off-by line; an agent never adds one${readOnly(pull)}`);
  if (SIGNED_OFF.test(pull.body)) found.push("the description carries a Signed-off-by line; an agent never adds one");
  return found;
}

export function disclosureFindings({ label, trailer, pull }) {
  if (label !== "label") return [];
  const found = [];
  if (!pull.labels.includes(DISCLOSURE_LABEL)) found.push(`the pull request has no "${DISCLOSURE_LABEL}" label, which the disclosure answer asks for`);
  if (!AUTHORSHIP.test(pull.body)) found.push("the description has no Authorship section, which the disclosure answer asks for");
  if (trailer === "assisted-by") {
    for (const commit of pull.commits.filter((entry) => !MERGE_COMMIT.test(subjectOf(entry.message)) && !ASSISTED_BY.test(String(entry.message ?? "")))) found.push(`commit ${short(commit.sha)} has no Assisted-by line${readOnly(pull)}`);
  }
  return found;
}

export const ruleFindings = ({ settings, pull }) => [
  ...titleFindings({ style: settings.mergeStyle, release: settings.release, pull }),
  ...signedOffFindings(pull),
  ...disclosureFindings({ label: settings.label, trailer: settings.trailer, pull }),
];
