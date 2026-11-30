## 1. Test first

- [x] 1.1 Change `tests/gate/check-outside.test.mjs`: the `exec` tmpfs, `--pids-limit 118`, `--memory 658m`, `--memory-swap 658m`, `--test-concurrency=2`, a non-slim image by digest with its Node version recorded, and a concurrency that comes from `images.json`.

## 2. Image and flags

- [x] 2.1 Pin the non-slim Node 22 image by digest in `tests/tools/gate/images.json` and record its Node version.
- [x] 2.2 Set the tmpfs `exec` option, the limits and the concurrency in `tests/tools/gate/check-outside.mjs` and `images.json`.

## 3. Proof

- [x] 3.1 Run `npm run check:outside` with Docker 29.8.2 and report the pass and fail counts.
