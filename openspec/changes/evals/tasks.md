## 1. Runner

- [ ] 1.1 Write `evals/run.mjs`: run G1 to G5 per client, exit 0, 1 or 3, refuse under a client ancestor and print the owner's command. Done: `evals/run.mjs` takes `--model <client>=<model>` and `--clients`, refuses under a client ancestor or an unreadable ancestry with the line of copy item 71 and its own command (nothing started, nothing written, exit 3), plays the 98 runs of `evals/cases/catalogue.mjs` per client through a starter seam, skips a client with its blocker, and exits 0, 1 or 3 (a failed bar wins over a skipped client); tested end to end with a fake starter in `tests/evals/run.test.mjs` (mutants M148, M246). Open: the starter that builds the world of each eval and starts the real client in the sandbox copy, and the `evals` npm script that waits for it; the per-client install of the sandbox copy is test-harness 2.6, owned by launcher-clients-fence and e2e; owned by evals.
- [x] 1.2 Print counts with their 95% upper bound and make a failed control exit 3
- [x] 1.3 Write the records `records/<date>-<client>-<model>.json` and keep raw transcripts under the gitignored folder

## 2. Cases and graders

- [ ] 2.1 Write the cases of G1 to G5 under `evals/cases`. Done: `evals/cases/catalogue.mjs` lists the runs of BARS.md (G1 two cells of 10 and G1.4 with 10, G2 with 14, G3 with 5 of each variant, G4 with 10 per prompt, G5 with 10) and the runs of every control, `evals/cases/judge.mjs` turns an observation into the bars that a run counts toward and fails, and `evals/cases/record.mjs` writes the record and the raw folder (`tests/evals/catalogue.test.mjs`). Open: the worlds (PR #5 and the PR of G1.4 in the fake gh, the clean checkout of G2, the toy repo of G3, the seeded leases and failing doctor row of G4, the scripted answers of G5), which need the starter of 1.1; owned by evals.
- [x] 2.2 Write the pure graders under `evals/graders` for the Claude, Codex and OMP event shapes
- [x] 2.3 Self-test the graders in `npm test` on canned transcripts, with the no-model controls of G1.5 and G4

## 3. Records

- [ ] 3.1 Run the evals for Claude, Codex and OMP from the owner's terminal and commit the records that meet the bars. Open: the run needs the owner's terminal and a login of each client (headless Claude is not logged in on this machine) and an agent never starts it because it spends real model calls on the owner's account (D740), and it needs the starter of 1.1; owned by evals.
- [ ] 3.2 List each skipped client with its blocker. Open: no client ran, so there is nothing to list; the runner prints `skipped <client>: <blocker>` for each client that it skips and never counts it green; owned by evals.
