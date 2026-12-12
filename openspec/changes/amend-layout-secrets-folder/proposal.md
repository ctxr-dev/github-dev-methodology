# Amend the layout spec so the secret dataset has one folder

## Why

The requirement "The skill folder holds references and assets by kind" in `release/layout` lists a subfolder `secrets` of the assets folder for the dataset shards, manifest and notices. D418 settled that the dataset lives in `assets/data/secrets/`, inside the digested folder `assets/data/`. The shipped tree follows D418, and the folder `assets/secrets/` held only a `.gitkeep`, so the spec named a folder that must not exist.

## What changes

- MODIFIED `release/layout`, requirement "The skill folder holds references and assets by kind": the dataset is named under data (`data/secrets`), the subfolder `secrets` of assets is removed from the list, and D418 is added to the decisions line. The clause that assets has no subfolder `secrets` of its own is an ADDED requirement of this change in the same capability, "The assets folder has no secrets folder of its own", because each requirement has at most 500 characters (D1087) and an amend change may add beside a MODIFIED requirement (D1093).
- The pull request `fix/rename-skeleton-drop-secrets-folder` removes the `.gitkeep`, the ownership line and the skeleton test entry, and adds a test that pins the single dataset folder.

## Capabilities

`release/layout` (modified).

## Impact

- The layout spec and the tree name the same folders for the secret dataset.
