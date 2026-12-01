# Splitting a big change

Who decides, in this order. The first level that has a rule wins:

1. Your request in the chat.
2. Your repository's rules and your own skills: AGENTS.md, CONTRIBUTING.md, the pull request template and any skill about splitting or stacking.
3. Calmer's size setting (`size.mode`).
4. This default method, which only applies if you have no rule of your own.

Read this page only when a size warning points to it. Everything below is a default and a suggestion, not a rule.

## Why split

A small pull request is easier to read, easier to review and easier to undo. Size does not predict how fast a merge happens, so treat the numbers as a guide. Cutting badly costs extra reviews, so cut only where the pieces really stand alone.

## The default method

1. Write down what the change is meant to achieve, in one or two sentences. Use the task's scenarios if it has them.
2. List the behaviours that can each be shown working on their own. One behaviour is one candidate piece.
3. Put the pieces in an order where each one builds on the ones before it and leaves the project working.
4. Give each piece its own test, written first, so the piece can be reviewed without the others.
5. Keep mechanical changes (renames, moves, formatting, tool-made files) in a piece of their own, apart from changes of behaviour.
6. Plan the pieces before you write code. Do not write the whole change first and cut it afterwards.

## Good cuts and weak cuts

- Good: a new interface with its first user; one module at a time; a data migration apart from the code that reads the new data; a refactor apart from the feature that needs it.
- Weak: a piece that does not compile or pass its tests alone; a piece with only half of a rule; a split by file type (all tests in one piece, all code in another).

## While you work

- Run `calmer pr check` after each piece. It counts the changed lines and files and names the largest files, so you can see where the weight is.
- Open the pieces in order. Each pull request says which piece it is and what comes next.
- If a later piece needs an earlier one that is not merged yet, base it on the earlier branch and say so in its description. Calmer reads stacks (`calmer stack status`) and does not create them in this version.
- Tool-made files such as lock files can be left out of the count with the `size.exclude` setting.

## When not to split

Some changes are large and still one thing: a generated file, a vendor update, a rename across the code base. Say so in the description and keep it as it is. If you have a rule of your own that allows it, your rule comes first.
