## Context

Wave 1, Main. Rule of the plan: ownership is by file prefix, one prefix one owner, and Main's seams and cross-slice contracts come first so that no slice edits another slice's files. The neutral core holds no provider or client name; everything host-specific is data or an adapter.

## Decisions

### Ports

- `Provider{id, capabilities, changeHost{snapshot, merge, requestReviews, reply, resolveThread, rerunChecks, checks, queue, refUrl, plus the optional `CHANGE_HOST_TOOLS` (`readText`, `pullFor`, `openPullsOfMine`)}, workItems{get, list, create, claim, plus the optional `WORK_ITEM_TOOLS` of the plan, validate, iterations and comment-read commands}, governance, probes(), contracts(), guardPatterns(), scopeFacts()}`; every capability is optional, and the work-item store and the change host are chosen apart (E25).
- `Upstream` is a separate optional port for `core/contribute` only. `bootstrap` builds `ctx.upstream` for `github.com/ctxr-dev/calmer` whatever the repository's host, so `contribute` works with no origin, on another host and on `branches-only`; that fixture runs before the ports freeze.
- `ChangeSnapshot` is the one PR fact model for `status`, `pr watch`, reviewer outcomes, merge scope, cleanup evidence and `adopt`. Its values come from neutral enums frozen in the fixtures; a provider maps its words with data it owns (GitHub: its mapping file, owned by the change-host slice).
- `ClientAdapter` carries the floors, `denyForm`, question limits, `shellKeepsCwd`, `payloadCwdFollows`, SessionStart shape, result and failed-call events, `askTextMax`, `askLinesMax` and `testedUpTo`, frozen from the signed wave-0 exit table (`shellKeepsCwd` and `payloadCwdFollows`: Claude true, Codex false, OMP false).
- `bootstrap` builds `ctx` once, after phase 1 of `resolve`. The hook path never builds a provider, except that a `scoped` lock decision reads the scope facts of the host provider through `scopeFactsOf`. Registry keys gate on `requires` in capability names; a failed requirement is inert with a reason, and with no capability in use there is no probe.
- `bootstrap` exports `productionRegistry()` (the GitHub change host and the GitHub work-item store), and `buildContext` passes its one `transport` to every `entry.create`. The port factories live beside it in `bootstrap/production-ports.mjs`: `lazyTransport(build)`, `lazyUpstream(build)`, `productionTransport(...)`, `productionUpstream(...)` and `productionRequestTransport(...)`, so that the composition root stays under the size cap. The provider modules are loaded by a literal dynamic `import()` inside those functions, because `providers/github/adapter.mjs` imports the host constants from `bootstrap`, and a static import back would read them before they exist; this also keeps the provider files and the request layer out of a hook process that never asks for them. The transport builds on its first call: it reads the `gh` login once, opens the rate-limit store of that host and login, and sends through `createTransport`.
- The dispatcher entry awaits `productionContext(seams)` from `bootstrap` when `calmer.mjs` is started as a program, and the default context of `main` stays the plain one for tests. The factory returns a context that holds `output`, `flags`, `args`, `env` and `cwd` as plain fields and defines every composed field as non-enumerable. Two reasons rule the shape. Nothing is read before a field is used, because `init` and `config` run in an account that may have no home, no recorded `git` and a layer that needs repair; and `core/init/run.mjs` builds its own view from `{...ctx, home}`, so a composed `identity` that a spread copied would hide the repository that `init` reads after it records the tools. `config` and `contextPack` are functions that exist at once and compose on first call, because `runtimeOf` reads both fields while it builds the runtime of every worktree command, and a getter there would read the layers of a command that needs no key. The composition reuses the readers that exist: `configContext` for the registry, profiles, atomic store and the git identity feed, `readLayers`, `isActive` and `resolve` for phase 1 and phase 2, and `detectClient` with the three adapters. A repository that is not set up composes as `branches-only` and builds no provider. The tracker kind is the one a layer names, else the tracker of the profile, because the init menu asks `tracker.kind` on `branches-only` only; `config(key)` therefore answers the structural keys from phase 1 and every other key from phase 2 with the capabilities that the built provider offers and the profile uses. The context pack is `createContextPack({config, workItems, permissionOf})`: `workItems` is read when the pack is called, because the store exists only after `buildContext` has run, and `permissionOf` is `permissionReader` over the same lazy transport, or `null` with no provider. The upstream of this build refuses every call with one sentence until the `contribute` change supplies the real one. `seams` (`account`, `env`, `cwd`, `exec`, `registry`, `assertSendable`) exist for tests; production passes none.

### Output and preview

- Envelope `{proto, ok, data, warnings, errors}`; schemas and goldens in the contracts fixture folder. The events golden starts as a hand-written seed.
- One preview file for every kind; one apply path in `preview.mjs`; the hook reads previews from its own home only and builds the ask sentence from the stored `touches[]`. `bound.home` is part of the digest. `pr-round` and `contribute-send` are the two kinds fixed here.

### Contracts

- On-disk `"v": 2` on every JSON file except the sentinel, which is one plain line. A `v` bump ships a one-way migration (`calmer migrate`, backup, preview, `--apply`), and the complete-v2-home fixture is a forever fixture.
- Exit codes 0 to 7. The launcher codes and protocol tokens are one file, `launcher-contract.mjs`, on the owner-merge list; node, the wrapper generator, the launcher test and COMPATIBILITY.md all read it.
- `loadFolder` in `data.mjs` is the one folder loader of the product and returns `{entries, digest}`. The ownership loader of the OpenSpec gate, `tests/tools/openspec/lib/ownership.mjs`, stays a separate parser, which narrows D432: the gate runs from a copy of the base tip that holds only its own prefixes, so it imports no product code, and a test keeps it so.
- `exec.mjs` runs the recorded `git`, `gh` and `ps` and, by name, `claude`, `codex` and `omp` with the argument lists of `core/drift/allowlist.mjs` only (D1351), drops relative PATH entries, always pipes; `execStream` hands chunks to the caller and resolves with `{status, stopped}`; `clientAncestor()` uses the recorded `ps`, reads a row that `ps` cannot give (BusyBox rejects `-p`) from `/proc/<pid>/stat`, and counts a missing record, or a row that neither gives, as a client above. `shellSyntax(path)` is the one fixed extra call: `/bin/sh -n <absolute path>`, parse only, with `PATH` as its whole environment, so the doctor can check the launcher without a second spawner and without widening `ALLOWED_TOOLS`.
- `nodeTest(dir)` is the second fixed extra call, for the contribute proof: exactly `node --test` in a folder under `<home>/contrib/`, with `PATH` and a throwaway `HOME` as its environment. Its twin on the write side is `removeProofTree(home, path)` in `fs-atomic.mjs`, which removes a tree only strictly inside `<home>/contrib/proof/` and never through a symlink. Neither adds `node` to `ALLOWED_TOOLS` or a general recursive remove.
- Generators export `outputs[]` and are found by file name by one runner; one test diffs every output.

### Sinks

- Three seams write or send: the output seam, `fs-atomic.mjs`, the request layer with its transports; `exec.mjs` is the only other spawner. Sink files `assets/sinks/<slice>.json` map a file kind to `document` or `machine`. `document` is masked at write and display; `machine` refuses an anchored token in a typed field, masks free text, and never touches an `integrity: true` field.
- The dispatcher installs the crash handlers; the exact-value layer is in memory only.

## Risks

- Freezing before wave 0 ends would freeze a guess: the adapter fields wait for the signed exit table, and a wave-0 surprise goes in as a change on this change.
- A requirement that restates data (an enum, a table) drifts from it: requirements name the schema or fixture and the data holds the values.

## Migration

None. This is new code on the renamed skeleton.
