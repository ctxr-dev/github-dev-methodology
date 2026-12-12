## MODIFIED Requirements

### Requirement: Development of this repository uses the product layout

The worktrees of this repository SHALL be in the worktrees root of the product layout, which is `~/.calmer/worktrees/…` while the Calmer home of the maintainer records no root, and its evidence, packed copy and snapshots SHALL be in its repo layer, which holds the folders evidence, bootstrap and snapshots in Calmer's own repository only. Those folders are written by the dev and gate tools and never by the product. `~/.calmer-dev` is retired after the conversion.

**Decisions**: D288, D607, D852

#### Scenario: The product never writes the evidence folders
- **GIVEN** a repository other than Calmer's own
- **WHEN** any product command runs
- **THEN** no evidence, bootstrap or snapshots folder appears in its repo layer

### Requirement: Clones, leases and worktrees have their own home folders

Lease chains SHALL be under `leases/<host>/<owner>/<repo>/<key>/<epoch>.json` in the Calmer home and worktrees under `<worktrees root>/<host>/<owner>/<repo>/<folder>/`; `local/<hash>` replaces the three path parts of a repository without origin. The managed clone of the Calmer upstream SHALL be under `clones/<host>/<owner>/<repo>/`, and the bundle, records and preview of one contribution under `contrib/<id>/`.

**Decisions**: D005, D062, D291, D288, D852, D895

#### Scenario: A lease chain sits under its repository
- **GIVEN** a claim for key `ABC-123` in `github.com/acme/app`
- **WHEN** the lease is written
- **THEN** its file is under the leases folder at github.com/acme/app/ABC-123/
