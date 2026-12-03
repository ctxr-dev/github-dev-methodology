## 1. Test first

- [x] 1.1 Change `tests/dev/bootstrap-token.test.mjs`: a classic, login or admin default login, an answer that is not a refusal and a login that cannot be read give one warning and no problem; no login and a refused token give nothing; the agent cases stay; a contributor's clone prints no warning.

## 2. Code

- [x] 2.1 Split `tests/tools/dev/bootstrap.mjs` so that `tokenProblems` returns the agent's problems and `defaultLoginNotice` and `bootstrapNotices` return the warning of the second read.
- [x] 2.2 Print the warning in `bootstrap:check` after the problems, without changing its exit code.

## 3. Proof

- [x] 3.1 Run the bootstrap tests and `npm run openspec:check`.
