# Release runbook

This is the order of a release, from the check of the candidate to the published package. A maintainer runs the steps. The owner does the steps that say so.

## 1. Check the release candidate

Run `npm test` and `npm run check` on the candidate. Every check must be green. None may be skipped, and none may be reordered to make it pass. Run `calmer validate release`; it names every release file that is wrong, including the README and the docs.

Check the version. The version in `package.json`, in the plugin manifests and in the docs must be the same. The install commands of the README and of the install pages name the tag of this release, and the docs guard fails when they name an older tag.

A Codex hook that never fires blocks the release. Run the client proofs and the evals in your own terminal: they never run in an agent session.

## 2. Review the security

Do the security review before the tag, not after. The token of your agent must be narrow, and the settings folder of your agent must be its own.

## 3. Archive the changes and commit the record

Archive every change of every slice, so that the record is complete. The release pull request commits the release record, the file evidence/release.json, and the plugin integrity list `integrity.json` that `tests/tools/release/integrity.mjs` writes. The list is a tripwire, not a proof. `calmer validate release` regenerates the exit table.

## 4. Merge the release pull request

The owner merges the release pull request through `npm run merge`, the guarded merge command.

## 5. Tag the release

Tag the merge commit with the plain version tag `v<version>`, for example `v2.0.0`. The tag must match the version in `package.json`.

## 6. release.yml checks the tag

The workflow `.github/workflows/release.yml` verifies the tag once and creates the GitHub release with the release notes. It needs both rulesets to be readable first.

## 7. publish.yml publishes the package

The owner dispatches the workflow `.github/workflows/publish.yml` and approves the publish. It publishes the checked tarball through trusted publishing, and it treats its input as untrusted.

## 8. Verify the published package

Install the published package in a clean container and run `calmer doctor`. Then the owner installs Calmer from the README, and `calmer doctor` is green.
