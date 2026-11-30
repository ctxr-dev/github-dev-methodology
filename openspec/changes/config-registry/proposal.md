## Why

Calmer v2 config is layered and inherited live, and every setting is a registry row. Without one resolver and one set of profile data, each command and each hook would read config its own way, and a hook could lift a lock from a built-in default. Wave 2 therefore builds the config, registry and resolution once, on the frozen seams of wave 1.

## What Changes

- Add the four config layers with their file shape, live inheritance, activation per repository and the writes that change a layer, previews and authority changes included.
- Add the registry row, its loader, the two-phase `resolve` with tombstones and the global-only mode, and the generated key catalog.
- Add the structural keys, the built-in defaults, the default-only keys and the five lock keys.
- Add the profile data: `branches-only` as the default, the other built-in profiles, the hierarchy rules, the switching rules and custom profiles.

## Capabilities

### New Capabilities

- `config/layers`: layer files, live inheritance, activation, locks in repositories that are not set up, writes.
- `config/registry-layers`: registry rows, the loader, `resolve` in two phases, the key catalog.
- `config/keys`: structural keys and built-in defaults.
- `core/profiles`: the profile data and the hierarchy rules.

## Impact

Wave 2, after `rename-skeleton`, `core-seams` and `secrets-core`. Other slices add their key rows in their own `assets/registry/<topic>.json` files and read this capability through `resolve`; they never edit the loader. The init slice reads the registry for its menu and its copy.
