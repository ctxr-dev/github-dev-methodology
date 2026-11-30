import assert from "node:assert/strict";
import { test } from "node:test";
import { check, name } from "../tools/openspec/guards/delta-lint.mjs";
import { makeTree } from "./tree-fixtures.mjs";

const CAPABILITY = "process/guards-text";
const DELTA_FILE = `openspec/changes/alpha/specs/${CAPABILITY}/spec.md`;
const MAIN_SPEC = { [`openspec/specs/${CAPABILITY}/spec.md`]: "# x\n\n## Purpose\nAn existing capability.\n\n## Requirements\n" };

const PURPOSE = "## Purpose\nGuards that fail on spec text that archive would silently drop from the main specs.\n\n";
const REQUIREMENT = [
  "### Requirement: Text outside blocks fails",
  "The delta-lint guard SHALL fail on text that archive would drop.",
  "**Decisions**: D001, D002",
  "",
  "#### Scenario: Text above the first section",
  "- **GIVEN** a delta with a line above the first section",
  "- **WHEN** delta-lint runs",
  "- **THEN** it fails and names the line",
  "",
].join("\n");
const GOOD = `${PURPOSE}## ADDED Requirements\n\n${REQUIREMENT}`;
const GOOD_AMENDMENT = `## MODIFIED Requirements\n\n${REQUIREMENT}`;

async function lint(t, delta, { options = {}, extra = {} } = {}) {
  const root = makeTree(t, { [DELTA_FILE]: delta, ...extra });
  return check({ root, ...options });
}

test("the guard is named delta-lint", () => {
  assert.equal(name, "delta-lint");
});

test("a well-formed delta that creates a capability passes", async (t) => {
  assert.deepEqual(await lint(t, GOOD), []);
});

test("a well-formed MODIFIED delta without a Purpose passes where the capability exists", async (t) => {
  assert.deepEqual(await lint(t, GOOD_AMENDMENT, { extra: MAIN_SPEC }), []);
});

test("text above the first section fails, a title line included", async (t) => {
  const [finding] = await lint(t, `stray line\n${GOOD}`);
  assert.match(finding, new RegExp(`^${DELTA_FILE.replaceAll("/", "\\/")}:1: text above the first ## section$`));
  assert.equal((await lint(t, `# Delta title\n\n${GOOD}`)).length, 1);
  assert.equal((await lint(t, `\`\`\`\ncode\n\`\`\`\n${GOOD}`)).length, 1);
});

test("a section other than ADDED, MODIFIED, REMOVED, RENAMED or Purpose fails", async (t) => {
  const findings = await lint(t, `${GOOD}\n## Notes\nSome notes.\n`);
  assert.equal(findings.length, 1);
  assert.match(findings[0], /## Notes is not an ADDED, MODIFIED, REMOVED, RENAMED or Purpose section/);
  const mainStyle = await lint(t, GOOD.replace("## ADDED Requirements", "## Requirements"));
  assert.match(mainStyle.join("\n"), /## Requirements is not an ADDED/);
  const doubleSpace = await lint(t, GOOD.replace("## ADDED Requirements", "## ADDED  Requirements"));
  assert.match(doubleSpace.join("\n"), /is not an ADDED/);
});

test("text between a section header and its first requirement fails", async (t) => {
  const findings = await lint(t, GOOD.replace("## ADDED Requirements\n\n", "## ADDED Requirements\n\nIntro text.\n\n"));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /text between ## ADDED Requirements and its first requirement/);
  const heading = await lint(t, GOOD.replace("## ADDED Requirements\n\n", "## ADDED Requirements\n\n### Notes\n\n"));
  assert.match(heading.join("\n"), /text between ## ADDED Requirements/);
});

test("a header with only blank lines before the first requirement passes", async (t) => {
  assert.deepEqual(await lint(t, GOOD.replace("## ADDED Requirements\n\n", "## ADDED Requirements\n\n\n\n")), []);
});

test("a delta that creates a capability needs a Purpose", async (t) => {
  const findings = await lint(t, GOOD.replace(PURPOSE, ""));
  assert.deepEqual(findings, [`${DELTA_FILE}: delta creates ${CAPABILITY} and has no ## Purpose`]);
});

test("a Purpose under 50 characters fails", async (t) => {
  const findings = await lint(t, GOOD.replace(/Guards that fail.*\n/, "Too short.\n"));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /## Purpose is under 50 characters/);
  const edge = "x".repeat(50);
  assert.deepEqual(await lint(t, GOOD.replace(/Guards that fail.*\n/, `${edge}\n`)), []);
  assert.equal((await lint(t, GOOD.replace(/Guards that fail.*\n/, `${edge.slice(1)}\n`))).length, 1);
});

test("a stub Purpose fails even when it is long enough", async (t) => {
  const generated = "TBD - created by archiving change alpha. Update Purpose after archive.";
  assert.ok(generated.length >= 50);
  const stubs = [generated, "TODO write the purpose of this capability once the design settles down", "tbd: to be decided later on, when the plan is final and settled"];
  for (const stub of stubs) {
    const findings = await lint(t, GOOD.replace(/Guards that fail.*\n/, `${stub}\n`));
    assert.equal(findings.length, 1, stub);
    assert.match(findings[0], /## Purpose is a stub/);
  }
});

test("a Purpose that is only a code fence counts as empty", async (t) => {
  const fenced = GOOD.replace(/Guards that fail.*\n/, "```\nGuards that fail on spec text that archive would silently drop.\n```\n");
  assert.match((await lint(t, fenced)).join("\n"), /## Purpose is under 50 characters/);
});

test("a Purpose in a delta that does not create the capability fails", async (t) => {
  const findings = await lint(t, GOOD, { extra: MAIN_SPEC });
  assert.equal(findings.length, 1);
  assert.match(findings[0], new RegExp(`## Purpose in a delta that does not create ${CAPABILITY}`));
});

test("two Purpose sections fail", async (t) => {
  const findings = await lint(t, `${GOOD}\n${PURPOSE}`);
  assert.match(findings.join("\n"), /more than one ## Purpose/);
});

test("a requirement without a Decisions line fails", async (t) => {
  const findings = await lint(t, GOOD.replace("**Decisions**: D001, D002\n", ""));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /requirement "Text outside blocks fails" has no \*\*Decisions\*\*: line with an ID/);
  assert.match(findings[0], new RegExp(`${DELTA_FILE.replaceAll("/", "\\/")}:\\d+:`));
});

test("an empty Decisions line and a Decisions line inside a scenario do not count", async (t) => {
  const empty = await lint(t, GOOD.replace("**Decisions**: D001, D002", "**Decisions**:"));
  assert.match(empty.join("\n"), /no \*\*Decisions\*\*: line with an ID/);
  const moved = GOOD.replace("**Decisions**: D001, D002\n", "").replace("- **GIVEN**", "**Decisions**: D001\n- **GIVEN**");
  assert.match((await lint(t, moved)).join("\n"), /no \*\*Decisions\*\*: line with an ID/);
  const fenced = GOOD.replace("**Decisions**: D001, D002\n", "```\n**Decisions**: D001\n```\n");
  assert.match((await lint(t, fenced)).join("\n"), /no \*\*Decisions\*\*: line with an ID/);
});

test("a scenario without Given, When or Then fails and names what is missing", async (t) => {
  const noGiven = await lint(t, GOOD.replace("- **GIVEN** a delta with a line above the first section\n", ""));
  assert.equal(noGiven.length, 1);
  assert.match(noGiven[0], /scenario "Text above the first section" lacks GIVEN$/);
  assert.match((await lint(t, GOOD.replace("- **WHEN** delta-lint runs\n", ""))).join("\n"), /lacks WHEN$/);
  assert.match((await lint(t, GOOD.replace("- **THEN** it fails and names the line\n", ""))).join("\n"), /lacks THEN$/);
  const bare = await lint(t, GOOD.replace(/- \*\*GIVEN\*\*[^]*names the line\n/, "It works.\n"));
  assert.match(bare.join("\n"), /lacks GIVEN, WHEN, THEN$/);
});

test("Given, When and Then count in any case and on one line, and plain words do not count", async (t) => {
  const oneLine = GOOD.replace(/- \*\*GIVEN\*\*[^]*names the line\n/, "**Given** a, **when** b, **Then** c\n");
  assert.deepEqual(await lint(t, oneLine), []);
  const plain = GOOD.replace(/- \*\*GIVEN\*\*[^]*names the line\n/, "- Given a\n- When b\n- Then c\n");
  assert.match((await lint(t, plain)).join("\n"), /lacks GIVEN, WHEN, THEN$/);
});

test("a requirement with no scenario fails", async (t) => {
  const findings = await lint(t, GOOD.replace(/#### Scenario[^]*names the line\n/, ""));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /requirement "Text outside blocks fails" has no scenario/);
});

test("every requirement and every scenario is judged on its own", async (t) => {
  const second = REQUIREMENT.replace("Text outside blocks fails", "Second rule").replace("**Decisions**: D001, D002\n", "");
  const findings = await lint(t, `${GOOD}\n${second}`);
  assert.equal(findings.length, 1);
  assert.match(findings[0], /requirement "Second rule" has no \*\*Decisions\*\*/);
});

test("MODIFIED requirements follow the same rules as ADDED ones", async (t) => {
  const findings = await lint(t, GOOD_AMENDMENT.replace("**Decisions**: D001, D002\n", ""), { extra: MAIN_SPEC });
  assert.match(findings.join("\n"), /requirement "Text outside blocks fails" has no \*\*Decisions\*\*/);
});

test("REMOVED entries in header or bullet form pass without Decisions or scenarios", async (t) => {
  const header = "## REMOVED Requirements\n\n### Requirement: Old rule\n**Reason**: gone\n";
  const bullets = "## REMOVED Requirements\n\n- ### Requirement: Old rule\n- `### Requirement: Other rule`\n";
  assert.deepEqual(await lint(t, header, { extra: MAIN_SPEC }), []);
  assert.deepEqual(await lint(t, bullets, { extra: MAIN_SPEC }), []);
  const stray = await lint(t, "## REMOVED Requirements\n\nThese are gone.\n- ### Requirement: Old rule\n", { extra: MAIN_SPEC });
  assert.match(stray.join("\n"), /text between ## REMOVED Requirements and its first requirement/);
});

test("RENAMED sections accept only FROM and TO lines", async (t) => {
  const renamed = "## RENAMED Requirements\n\n- FROM: `### Requirement: Old`\n- TO: `### Requirement: New`\n";
  assert.deepEqual(await lint(t, renamed, { extra: MAIN_SPEC }), []);
  const stray = await lint(t, `${renamed}Rename notes.\n`, { extra: MAIN_SPEC });
  assert.match(stray.join("\n"), /text in ## RENAMED Requirements that is not a FROM or TO line/);
});

test("headers and Decisions lines inside code fences are not structure", async (t) => {
  const fenced = GOOD.replace("- **WHEN** delta-lint runs", "```md\n## Notes\n### Requirement: Fake\n```\n- **WHEN** delta-lint runs");
  assert.deepEqual(await lint(t, fenced), []);
});

test("the change option lints one change only", async (t) => {
  const root = makeTree(t, {
    [DELTA_FILE]: GOOD,
    [`openspec/changes/beta/specs/${CAPABILITY}-b/spec.md`]: `stray\n${GOOD}`,
  });
  assert.deepEqual(await check({ root, change: "alpha" }), []);
  assert.equal((await check({ root, change: "beta" })).length, 1);
  assert.equal((await check({ root })).length, 1);
});

test("a change that does not exist is a finding", async (t) => {
  const root = makeTree(t, { [DELTA_FILE]: GOOD });
  assert.deepEqual(await check({ root, change: "ghost" }), ["openspec/changes/ghost does not exist"]);
});

test("archived changes and changes without specs are not linted", async (t) => {
  const root = makeTree(t, {
    [`openspec/changes/archive/2026-11-30-old/specs/${CAPABILITY}/spec.md`]: `stray\n${GOOD}`,
    "openspec/changes/empty/proposal.md": "x",
  });
  assert.deepEqual(await check({ root }), []);
});

test("findings from several delta files each name their own file", async (t) => {
  const root = makeTree(t, {
    "openspec/changes/alpha/specs/area/one/spec.md": `stray\n${GOOD}`,
    "openspec/changes/alpha/specs/area/two/spec.md": GOOD.replace("**Decisions**: D001, D002\n", ""),
  });
  const findings = await check({ root });
  assert.equal(findings.length, 2);
  assert.match(findings[0], /^openspec\/changes\/alpha\/specs\/area\/one\/spec\.md:1:/);
  assert.match(findings[1], /^openspec\/changes\/alpha\/specs\/area\/two\/spec\.md:\d+:/);
});
