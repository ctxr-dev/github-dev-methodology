# Splitting a big change

Who decides, in this order. The first level that has a rule wins:

1. Your request in the chat.
2. Your repository's rules and your own skills: AGENTS.md, CONTRIBUTING.md, the pull request template and any skill about splitting or stacking.
3. Calmer's size setting (`size.mode`).
4. This default method, which only applies if you have no rule of your own.

Read this page only when a size warning points to it. Everything below is a default and a suggestion, not a rule.

## Why split

A small pull request is easier to read, easier to review and easier to undo. Size does not predict how fast a merge happens, so treat the numbers as a guide. Cutting badly costs extra reviews, so cut only where the pieces really stand alone.

## What the warning says

`calmer pr check` counts the changed lines and the changed files, leaves out what `size.exclude` names, and prints the largest files.

- Above 200 changed lines or 10 files, it says the change is larger than a reviewer reads comfortably.
- Above 400 changed lines or 20 files, it says the change is much larger. With `size.mode` set to `block`, `calmer pr check` and `calmer merge` stop here until the work is split.
- With `size.mode` set to `off` nothing is counted and this page is not pointed to.
- When the list of files was cut short, the line says "at least", because the real change is larger than the count.

Look at the largest files first. One file that holds most of the lines shows where the first cut goes.

## The default method

1. Write down what the change is meant to achieve, in one or two sentences. Use the task's scenarios if it has them.
2. List the behaviours that can each be shown working on their own. One behaviour is one candidate piece.
3. Put the pieces in an order where each one builds on the ones before it and leaves the project working.
4. Give each piece its own test, written first, so the piece can be reviewed without the others.
5. Keep mechanical changes (renames, moves, formatting, tool-made files) in a piece of their own, apart from changes of behaviour.
6. Plan the pieces before you write code. Do not write the whole change first and cut it afterwards.

`calmer split <task-file>` reads a task that has scenarios and prints a plan that groups them into slices, three scenarios to a slice unless you pass `--per <scenarios>`. It only reads: it opens nothing and changes nothing.

- Read the plan as a first draft. Change it where a slice would not stand alone.
- The checks that every slice keeps, and the lines that ask to be verified, are printed once for all slices. Copy them into each piece.
- A task with one scenario has nothing to split, and the command says so.

## Where to cut

- By behaviour: one rule, one command or one screen per piece. A reviewer can answer "does this do what it says" for each piece.
- By layer, when the layers can be used apart: a data format with its reader, then the code that writes it, then the command that exposes it.
- By risk: a change that touches security, money or stored data goes in a piece with few other changes, so it gets the full attention of a reviewer.
- By kind: a refactor before the feature that needs it, a rename before the change that uses the new name, a data migration before the code that reads the new shape.
- By owner: if two teams or two areas review the change, give each area its own piece.

## Ordering the pieces

- Put the piece that others depend on first.
- Put the piece that is easiest to approve early, so the review can start while later pieces are still being written.
- Put the piece with the most doubt where the author can still change the plan, which is early, before later pieces are built on it.
- Leave removal of old code for the last piece, once nothing uses it.
- Check that the project builds and its tests pass after every piece, in the order they will merge.

## Writing each piece

- Title it for what it does, not for its place in the series.
- Say in the first line of the description which piece it is, for example "piece 2 of 4", and what comes next.
- List what the piece leaves out on purpose, so a reviewer does not look for it.
- Keep the tests of a piece in that piece. A test that only passes once a later piece lands belongs in the later piece.
- If a piece needs a temporary bridge, such as a flag that is off or an old name kept for now, say so in the description and name the piece that removes it.

## Stacked pieces

A later piece that needs an earlier one that is not merged yet can be based on the earlier branch.

- Say so in the description and link the earlier pull request.
- Merge from the bottom up. After each merge, point the next piece at the default branch and update it.
- When the bottom piece changes after review, update the pieces above it before asking for another review.
- `calmer stack status <pr>` shows which entry of a stack a pull request is, the branch the stack sits on, and the state of every entry. Calmer reads stacks in this version and does not create them.

## Before you open a piece

- The title and the first line of the description say which piece it is.
- The tests of the piece pass on a clean checkout of its branch, without the later pieces.
- `calmer pr check` shows the piece below the warning size. If it does not, the description says why the piece stays whole.
- Read the diff once as a reviewer would, and move any stray edit to the piece it belongs to.
- The description links the piece before it and the piece after it.

## When one piece is still too big

Look for a second seam inside it: a part that only moves code, a part that only adds tests, a part that only changes data. If there is none, keep the piece whole and say why in the description. A reviewer who knows the reason can read a large piece faster than a reviewer who has to guess.

## A worked example

The change adds a retry to an upload client, with a new setting and a page in the docs. It is about 650 changed lines, of which 180 are a move of the old client into its own folder.

1. Piece 1: move the client into its own folder with no change of behaviour. It is large, but a reviewer can check that it is only a move.
2. Piece 2: add the setting, its default and its test. No code reads it yet.
3. Piece 3: add the retry, read the setting and test the cases that matter: no retry on a refused login, a stop after the last try, a wait between tries.
4. Piece 4: write the docs page and the changelog line.

Each piece builds and passes its tests alone. Piece 1 can merge while piece 3 is still being written, because nothing in piece 3 changes what piece 1 does.

## While you work

- Run `calmer pr check` after each piece. It shows where the weight is, and it shows when a piece has grown past its plan.
- Open the pieces in order. Each pull request says which piece it is and what comes next.
- Tool-made files such as lock files can be left out of the count with the `size.exclude` setting.
- If a piece grows while you write it, stop and cut it again. A late cut costs less than a long review of one big piece.

## Good cuts and weak cuts

- Good: a new interface with its first user; one module at a time; a data migration apart from the code that reads the new data; a refactor apart from the feature that needs it.
- Weak: a piece that does not compile or pass its tests alone; a piece with only half of a rule; a split by file type (all tests in one piece, all code in another).

## When not to split

Some changes are large and still one thing: a generated file, a vendor update, a rename across the code base. Say so in the description and keep it as it is. If you have a rule of your own that allows it, your rule comes first.
