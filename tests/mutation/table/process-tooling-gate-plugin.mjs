const STEPS = "tests/tools/gate/steps.mjs";
const PLUGIN_TESTS = "tests/gate/plugin-step.test.mjs";

const swap = (find, replace) => ({ file: STEPS, find, replace });
const killer = (test) => ({ file: PLUGIN_TESTS, test });

const WARNING_FAILS = killer("a manifest that only warns fails the plugin step, because the validator runs with --strict");
const EVERY_TARGET_STRICT = killer("every target is validated with --strict, the plugin folder and the marketplace catalog alike");

export const rows = [
  {
    id: "m1951-the-plugin-step-validates-without-strict",
    mutant: "M1951",
    defect: "the plugin step runs claude plugin validate without --strict, so a manifest with a warning passes the gate while the release layout spec demands a clean strict validation",
    killedBy: [WARNING_FAILS, EVERY_TARGET_STRICT],
    edits: [swap('["plugin", "validate", "--strict", target]', '["plugin", "validate", target]')],
  },
  {
    id: "m1952-a-failing-target-is-not-counted",
    mutant: "M1952",
    defect: "the plugin step counts no failure for a target whose validation exits non-zero, so the step is green whatever the validator says",
    killedBy: [WARNING_FAILS],
    edits: [swap("failed += 1;", "failed += 0;")],
  },
  {
    id: "m1953-the-marketplace-catalog-is-not-validated",
    mutant: "M1953",
    defect: "the plugin step validates the plugin folders and leaves the marketplace catalog out, so a catalog with a warning passes",
    killedBy: [EVERY_TARGET_STRICT],
    edits: [swap('[...plugins, "."]', "plugins")],
  },
  {
    id: "m1954-only-an-exit-above-one-fails-a-target",
    mutant: "M1954",
    defect: "the plugin step reads exit code 1, the code that --strict gives a warning, as a pass",
    killedBy: [WARNING_FAILS],
    edits: [swap("result.status !== 0", "result.status > 1")],
  },
];
