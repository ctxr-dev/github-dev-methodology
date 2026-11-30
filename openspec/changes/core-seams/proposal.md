## Why

Every Calmer v2 slice codes against the same ports, output shape, preview file, on-disk format and write seams. If those are not frozen first, two slices add to one file or invent two shapes for one fact. Wave 1 therefore starts with the seams and contracts, and no slice starts before they are committed.

## What Changes

- Add the neutral ports: the provider, the separate upstream port and the client adapter, with the neutral change snapshot and its enums, and the composition root that builds the context.
- Add the JSON envelope with frozen schemas and golden fixtures, and the one preview file with its single apply path.
- Add the cross-slice contracts: the on-disk format and its migration rule, the exit codes, the version counters, the launcher exit table, the folder loader, the one runner of local processes and the generator runner.
- Add generic work keys and the rule that Calmer ships no tracker adapter.
- Add the three write seams, the sink files and the two sink modes that the secret masker sits behind.

## Capabilities

### New Capabilities

- `core/ports`: provider, upstream and client ports, the change snapshot, the composition root.
- `core/output`: the JSON envelope, the frozen payloads and verbatim tables.
- `core/preview`: the preview file, the single apply path, typed `touches[]`.
- `core/contracts`: on-disk format, exit codes, versions, launcher table, loader, exec, generators.
- `tracker/work-keys`: generic work keys, no tracker adapter.
- `secrets/sinks`: the three seams, the sink files and the two modes.

## Impact

Main owns the seams and the contract fixtures; the prefixes are in the ownership file of this change. Wave 1 depends on wave 0 (the signed exit table and the API and client probes). Every other change reads these capabilities and none edits their files; a needed change goes to this change's owner.
