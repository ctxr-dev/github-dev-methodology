## MODIFIED Requirements

### Requirement: Check outside runs the tests in an offline container fed from stdin

`npm run check:outside` SHALL send `git archive HEAD` on stdin to a container of a digest-pinned Node 22 image that carries `git` and `ps`, run as a named non-root user with `--network none`, `--read-only`, `--tmpfs /tmp:exec`, `--pids-limit`, `--memory`, `--memory-swap` and `--test-concurrency=2`, and SHALL refuse an image that only a tag names.

**Decisions**: D277, D602

#### Scenario: The container has no network and bounded resources

- **GIVEN** a committed tree and a pinned image
- **WHEN** `npm run check:outside` runs
- **THEN** `docker run` is called with every one of those options and the archive of `HEAD` on stdin

#### Scenario: The tests can run executables from the temp folder

- **GIVEN** the tests create executable files under `/tmp`
- **WHEN** `npm run check:outside` runs
- **THEN** the `/tmp` tmpfs carries the `exec` option and the command runs `node --test` with `--test-concurrency=2`

#### Scenario: The image carries git and ps

- **GIVEN** the image of `tests/tools/gate/images.json` named by the `outside` key
- **WHEN** it is resolved
- **THEN** it is the non-slim Node 22 image by digest, and its Node version is recorded next to it

#### Scenario: A tag-only image is refused

- **GIVEN** an image named by a tag with no digest
- **WHEN** the image is resolved
- **THEN** it fails with `not pinned by digest`
