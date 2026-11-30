## 1. Runner

- [ ] 1.1 Write `evals/run.mjs`: run G1 to G5 per client, exit 0, 1 or 3, refuse under a client ancestor and print the owner's command
- [ ] 1.2 Print counts with their 95% upper bound and make a failed control exit 3
- [ ] 1.3 Write the records `records/<date>-<client>-<model>.json` and keep raw transcripts under the gitignored folder

## 2. Cases and graders

- [ ] 2.1 Write the cases of G1 to G5 under `evals/cases`
- [ ] 2.2 Write the pure graders under `evals/graders` for the Claude, Codex and OMP event shapes
- [ ] 2.3 Self-test the graders in `npm test` on canned transcripts, with the no-model controls of G1.5 and G4

## 3. Records

- [ ] 3.1 Run the evals for Claude, Codex and OMP from the owner's terminal and commit the records that meet the bars
- [ ] 3.2 List each skipped client with its blocker
