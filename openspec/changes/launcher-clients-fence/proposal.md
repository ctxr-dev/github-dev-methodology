## Why

Calmer's locks are enforced by the client's own hook, and prose is never accepted for a locked action. That needs a hook layer that fails closed when it can decide, never locks ordinary work when it is broken, and works the same on Claude Code, Codex and OMP. The write fence keeps one session out of another session's worktree, and the secret hooks keep a credential out of a send, a push and the model's view of a tool result.

## What changes

- Add `locks/hooks`: the single `launcher.sh` with its line protocol, the recorded node, the stamps, the switch read, the deny probe, the hook wiring and the timing numbers.
- Add `locks/hook-wrapper`: the inline wrapper (read cap, stdin drain) and the generated fallback list that it applies while the launcher is broken.
- Add `locks/write-fence`: the minimal write fence B1 for Claude and OMP while leases are live.
- Add `clients/adapters`: the three `ClientAdapter` implementations, the deny forms, the version floors, how `ask` reaches each client, and the OMP extension with its two stages.
- Add `clients/secret-hooks`: the wiring of the outbound guard, the write guard, the push scan and the result masking into the hooks, with their own switch.

## Out of scope

- The decision function, the tokenizer, the pattern rows and the protected paths (`authority-core`).
- The masking engine, the dataset, the allowlist and the push-scan code (`secrets-core`, `secrets-controls`); these hooks only call them.
- The Codex rules file and the SessionStart banner (`init-harness`) and the `doctor` lines (`doctor`).
- The launcher's exit table `launcher-contract.mjs`, the switch reader and the `ClientAdapter` port (`core-seams`); the adapters implement the port.

## Impact

- New files under the prefixes of the ownership file `openspec/ownership/launcher-clients-fence.json`: the client adapters and launcher, the hook files, the OMP extension, `hook-wiring.mjs` and the fence module.
- The OMP extension, `launcher.sh` and `launcher-contract.mjs` are on the owner-merge list, because they decide what a broken hook does.
- Generated files (the two hook files, `fallback.json`, `stage1.generated.mjs`) are outputs of `hook-wiring.mjs` and covered by the staleness test.
