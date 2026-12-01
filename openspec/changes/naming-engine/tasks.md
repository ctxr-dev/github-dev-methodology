## 1. Engine

- [x] 1.1 Write the failing grammar and escape tests, then the `template` and `tokens` modules under `core/naming`.
- [x] 1.2 Write `render` with the required-value error, the cuts, the byte cap and the `-2` collision suffix.
- [x] 1.3 Write `parse` as the `naming.key_pattern` finder (one key, two keys, none).
- [x] 1.4 Write `check`: the four previews per mode, `git check-ref-format --branch`, the 244-byte limit, parse-back and the warnings.

## 2. Modes

- [x] 2.1 Add the registry rows for `naming.branch`, `naming.title`, `naming.body` and `naming.key_pattern`, with the four option ids.
- [x] 2.2 Write the built-in strings for the three texts; test that no preview contains `calmer` and that only the prefix card starts with `calmer/`.
- [x] 2.3 Write the own-rules path: the detached locked worktree name and the Work key line of the session context.

## 3. Command and slice files

- [x] 3.1 Write the hidden command `naming`.
- [x] 3.2 Write the doctor check and the release check, found by file name. The engine writes no file, so the slice has no sink file: the sinks loader refuses a file with no kind.
- [x] 3.3 Run the section 5 tests, including the no-Calmer-name test for every built-in preview.
