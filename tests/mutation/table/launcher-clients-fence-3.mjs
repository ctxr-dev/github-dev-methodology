const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const UPSTREAM_GUARD = "plugins/calmer/skills/calmer/scripts/clients/secrets/upstream-guard.mjs";
const COST_TEST = "tests/launcher/hook-gh-flags-cost.test.mjs";
const REPOS_ONCE = killer(COST_TEST, "D1199: the upstream guard reads the text of a call once however many pieces of it are checked");
const TEXTLESS_ONCE = killer(COST_TEST, "D1199: the upstream guard strips the text flags of a send once however many pieces of it are checked");

export const rows = [
  { id: "m2621-the-inline-repos-of-a-call-are-read-again-for-every-piece", mutant: "M2621", defect: "the inline repositories of a call are read from the call text again for every text piece of a send, so a gh call with many text flags unwraps the whole text once for each flag and a call of the text limit does not finish", killedBy: [REPOS_ONCE], edits: [swap(UPSTREAM_GUARD, "const reposOf = remembered(inlineRepos);", "const reposOf = inlineRepos;")] },
  { id: "m2622-the-text-flags-of-a-send-are-stripped-again-for-every-piece", mutant: "M2622", defect: "the text flags of a send are stripped from its words again for every text piece, so a gh call with many text flags reads all of its words once for each flag", killedBy: [TEXTLESS_ONCE], edits: [swap(UPSTREAM_GUARD, "const textlessOf = remembered(withoutTexts);", "const textlessOf = withoutTexts;")] },
  { id: "m2623-the-guard-keeps-no-reading-for-the-next-piece", mutant: "M2623", defect: "the helper that keeps a reading for the next piece of a call forgets it at once, so every reading of the guard is made again for every piece", killedBy: [REPOS_ONCE, TEXTLESS_ONCE], edits: [swap(UPSTREAM_GUARD, "if (!known.has(key)) known.set(key, read(key));", "known.set(key, read(key));")] },
];
