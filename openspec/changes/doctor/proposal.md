## Why

A lock that a client silently ignores, a hook that does not run, a recorded binary that was swapped and a plugin file that changed are all failures that the user cannot see from inside a client. `calmer doctor` is where each of them shows as a plain line, red or yellow, and never as "advisory".

## What changes

- Add `clients/doctor`: the lines of `calmer doctor` about the hook layer and the clients. They are the Hooks line and its canary, the last hook failure, the Clients line with the version floors and `testedUpTo`, the Codex lines, the recorded `node`, `git`, `gh` and `ps`, the sentinel check, the switch and authority lines, the launch-environment variables, the Secrets and Token lines, the Plugin files line and the deny proof.

## Out of scope

- The doctor lines that other slices own through their own `doctor-checks` files (governance and rulesets, token-scope checks for the change host, the contract drift lines of `selfheal`).
- The hook and launcher behaviour that the stamps and failure files come from (`launcher-clients-fence`).
- The Codex rules file itself (`init-harness`).

## Impact

- One command file and one doctor-check file under the prefixes of `openspec/ownership/doctor.json`.
- `doctor` reads the stamp files, the failure file, the records of `state/` and the plugin folder, and writes nothing except a missing record from a terminal.
