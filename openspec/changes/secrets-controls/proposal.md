## Why

The masker core of wave 1 hides secrets in Calmer's own output. Secrets also leave through sends that an agent makes, through pushes, and through tool results that the model reads, and the pattern data must stay current without any network step on a user's machine. The owner's rule is that the only bypass is an explicit YES for one value, typed by a person. This change adds the controls around the masker, in wave 2.

## What changes

- Add the refresh tool and its gates, the generated shards, the manifest, the notices and `copy.json`, the contract `secrets.pattern-data` and the age check of `validate release` (capability `secrets/refresh`).
- Add the allowlist store, the key, the block and push records, the scan epoch, `calmer secrets allow`, `calmer secrets scan <id>`, `calmer secrets off` and the Secrets line of `doctor` (capability `secrets/allowlist`).
- Add the outbound decision with its carrier rules, the push scan with its range, reader and cleared record, and the result-masking function with its chunks, deadline and notices (capability `secrets/outbound`).

## Out of scope

- The wiring of the outbound guard, the write guard, the inline wrapper and the result hooks in the three clients is `launcher-clients-fence` (wave 3a); this change provides the functions that the hooks call.
- The send classification of GitHub operations is `request-layer` and `authority-core`; the always-deny row for the allowlist is an authority row.
- `contribute` calls `assertSendable` and keeps no pattern list of its own (a later change).
- Rewriting a call (`updatedInput`) is deferred to v2.1.

## Capabilities

- New: `secrets/refresh`, `secrets/allowlist`, `secrets/outbound`.
- The capability `secrets/outbound` holds 23 requirements because the push scan and the result masking share its decision function; the allowlist capability holds 21.
