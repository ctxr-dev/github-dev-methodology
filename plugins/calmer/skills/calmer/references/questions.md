# Asking the user

Use this page when Calmer needs a choice from the user: `calmer init`, or any decision in a round. The rules are the same on every client.

## The tool and who asks

Ask with the question tool of the client you run in, and then call Calmer with the answer as flags. Do not print a question in chat when the client has a tool for it.

| Client | Options per question | Notes |
|---|---|---|
| Claude Code | 2 to 4 | a header of at most 12 characters |
| Codex | 2 to 3 | the tool works only in Plan mode |
| OMP | none | print a numbered list |

A subagent cannot ask on any client. When a subagent needs an answer, it returns the question to the main thread, and the main thread asks.

## A long question and no tool

- A question with more options than the client takes shows a first page and a last option "More choices". `calmer init --limit <n>` pages for you: give it the option limit of the client, 4 for Claude Code and 3 for Codex.
- With no question tool, or in OMP, print the question and its options as a numbered list and read the number back.
- Show the question and the options in the language that the user writes. The answers that you send stay the English option ids; display text is never an answer.

## The init flow

1. `calmer init --menu --json` lists the categories that have a live question and marks each one as overridden here or inherited from another place. Page 1 holds "Keep everything as is", "Permissions and safety", "Pull requests" and "More choices". "Keep everything as is" alone is a valid answer: nothing is overridden and everything inherits.
2. Ask which categories to change, then run `calmer init --categories <ids> --questions --json` with the ids that were chosen. It prints only the questions of those categories. The first option of every question keeps what the place above uses.
3. Ask each question, in order, with the texts that Calmer printed. Do not reword a question or an option.
4. Send the answers: `calmer init --answers '{"answers":[{"question":"Q3.1","option":"inherit"}]}'`. A question with a typed answer sends `{"question":"Q4.4","text":"dana-lead, sam"}` and no option.
5. Calmer prints a preview and changes nothing yet (exit 4). Show the preview exactly as printed. After the user agrees, run `calmer init --apply <preview-id>`. If the user declines, run `calmer init --decline`.

Run it at the layer that the user means: `--layer global` for their own defaults, `org` for an organization, `repo` for this project. Inside a repository the default is `repo`.

## The ordered answer list for reviewers

The review questions Q4.2 to Q4.6.1 build one list of reviewers, so their answers go in one ordered list in the `answers` array of the same `--answers` call.

1. Answer Q4.2 once, and first: `nobody`, `copilot`, `people` or `other`.
2. Then, for each reviewer, in this order: Q4.3 (the kind: `human`, `team` or `bot`, only after `other`), Q4.4 (the names, typed), Q4.5 (when: `always`, `if-nobody` or `files`), Q4.6 (the paths, one on each line, only after `files`) and Q4.6.1 (another reviewer: `yes` or `no`).
3. Every Q4.6.1 ends one reviewer. A `yes` means the next reviewer follows with its own Q4.3, Q4.4 and the rest; the last Q4.6.1 must be `no`.
4. `copilot` fills the one Copilot entry and asks nothing more; `people` skips Q4.3 and takes every name of Q4.4 as a person; `nobody` writes an empty list.

An example with two reviewers, a team that is asked only when nobody else was, then a bot that is asked every time:

```json
{"answers":[
  {"question":"Q4.2","option":"other"},
  {"question":"Q4.3","option":"team"},
  {"question":"Q4.4","text":"acme/security"},
  {"question":"Q4.5","option":"if-nobody"},
  {"question":"Q4.6.1","option":"yes"},
  {"question":"Q4.3","option":"bot"},
  {"question":"Q4.4","text":"coderabbitai[bot]"},
  {"question":"Q4.5","option":"always"},
  {"question":"Q4.6.1","option":"no"}
]}
```

Calmer refuses a list that does not fit, writes nothing and reads nothing from GitHub: Q4.4 answered before Q4.2, a team name without an organization, a name that appears twice, a question answered twice for one reviewer, or a list that ends with Q4.6.1 `yes`. Its message names the answer that does not fit; fix that answer and send the whole list again.

The list a layer writes replaces the list of the places above. A name that a place above holds and the answers leave out is stored as removed, so `nobody` in a repository removes the reviewers that its organization asks. The first option of Q4.2 deletes the key from this layer and inherits again.
