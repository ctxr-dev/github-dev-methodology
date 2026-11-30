## Why

Wave 0 measured `check:outside` as it is specified and found that it can never pass. The pinned slim image has no `git` and no `ps` (334 of 855 tests fail), Docker mounts the `/tmp` tmpfs `noexec` unless `exec` is given (142 tests fail where git exists), and the process count follows `--test-concurrency`, so the pids limit and the concurrency must be set together. The measurements are in `tests/fixtures/live/git/container-check-outside.json` on `test/w0-g`. The reopened lock review (item 1.17) decided the fix.

## What changes

- MODIFIED `process/local-gate`, requirement "Check outside runs the tests in an offline container fed from stdin": the image is a digest-pinned Node 22 image that carries `git` and `ps` (the exact 22.22.3 is dropped), the tmpfs has `exec`, and the tests run with `--test-concurrency=2`.
- `tests/tools/gate/images.json`: the `node22` image is the non-slim `node@sha256:e13726ca604184d7a91fcacab1fc09eefd642dc28e79ac34e85540dd93b78cfb` (Node 22.23.5, recorded under `nodeVersions`); the limits are `--pids-limit 118` and `--memory 658m` with `--memory-swap` equal, twice the largest peak measured at concurrency 2 (59 pids, 328.8 MiB).
- `tests/tools/gate/check-outside.mjs`: `--tmpfs /tmp:rw,exec,nosuid,size=256m`, and the container command reads its concurrency from `images.json` instead of a second copy of the number.

## Out of scope

- The Node 24 and Node 26 images and the `check:matrix` legs.
- A derived image: a registry digest is the only pin that this gate accepts.

## Impact

- `check:outside` can pass on a machine with Docker 29 and the pinned image; the 256m tmpfs holds the extracted tree with about 36 percent headroom.
- The `node22` key of `images.json` is also a matrix leg name; it now names the non-slim image. A matrix run that must use Node 22.22.3 exactly needs its own entry when that step is built.
