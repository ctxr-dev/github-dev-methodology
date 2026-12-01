export const COMBINED = `## Why
Second runs of plan sync can create duplicate issues, which wastes review time.

## Acceptance
### Scenario: Second run creates nothing
- GIVEN a manifest that was synced once
- WHEN \`calmer plan sync plan.json\` runs again
- THEN it prints \`0 created\` and exits 0
- VERIFY: \`node --test tests/work-items/plan.test.mjs\` -> exit 0
### Scenario: A missing label is refused
- WHEN the manifest names a label that does not exist
- THEN the run stops with exit 1 and \`label is missing\`
- VERIFY: \`node --test tests/work-items/plan.test.mjs\` -> exit 0
### Scenario: Unchanged
- WHEN \`calmer validate labels\` runs on a repo with every label
- THEN it SHALL CONTINUE TO exit 0
- VERIFY: \`npm test\` -> green on base
`;

export const COMMANDS = `## Why
A chore with a list of commands is enough for the checker.

## Acceptance
- [ ] \`node --test tests/work-items\` -> exit 0
- [ ] UNCHANGED: \`npm test\` -> green on base
`;

export const READY = `## Why
Second runs of plan sync can create duplicate issues, which wastes review time and breaks links.

## Action items
- Read the ledger before every create
- Adopt only issues the user's login created

## Acceptance
- [ ] \`node --test tests/work-items/plan.test.mjs\` -> exit 0
- [ ] UNCHANGED: \`npm test\` -> green on base

## Implementation pointers
- \`plugins/calmer/skills/calmer/scripts/providers/github/plan-sync.mjs\`
- Prefer the ledger over search; never trust a marker from another author.

## Out of scope
- Rewriting existing issues.

## Test plan
- \`node --test tests/work-items\` passes on the default branch before the change.

## Stop conditions
- Stop and ask if GitHub refuses createIssue twice.
`;

export const scenarioBlock = (title, extra = "") => `### Scenario: ${title}
- WHEN \`calmer plan sync p.json\` runs
- THEN it prints \`ok ${title.length}\` ${extra}
- VERIFY: \`node --test tests/work-items\` -> exit 0
`;
