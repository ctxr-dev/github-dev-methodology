# Amend the layout spec so the data folder names the files it holds

## Why

The requirement "The guard and data assets have fixed files" in `release/layout` says the data folder holds owners.json, overlap-topics.json and review-people.json. The shipped folder `assets/data/` holds no owners.json: the owner of a path is read from `openspec/ownership`, and the pull request `chore/ownership-core-seams-stale-prefixes` already removed the last ownership prefix that named the file. The folder holds two more entries that the sentence does not name, the subfolders `secrets` (the secret dataset, D418) and `unicode` (`unicode-classes.json`, D396). The spec named a file that must not exist and left two folders unnamed.

## What changes

- MODIFIED `release/layout`, requirement "The guard and data assets have fixed files": the data folder holds overlap-topics.json, review-people.json, `secrets` and `unicode` and no other file or folder, so it holds no owners.json. The guard sentence is copied unchanged. D418, D396 and D904 are added to the decisions line, and a scenario lists the data folder.
- The pull request `fix/rename-skeleton-data-folder-files` adds a test that pins the four entries of the data folder.

## Capabilities

`release/layout` (modified).

## Impact

- The layout spec and the tree name the same entries for the data folder, and a new file in the folder needs an amend of the spec first.
