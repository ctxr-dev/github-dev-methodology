export const LINE_LIMIT = 150;
export const PAIRS = Object.freeze([[1, 2], [3, 4], [5, 6]]);

const sameSet = (left, right) => left.length === right.length && left.every((item) => right.includes(item));

export function withinLimit(slice) {
  return Number.isInteger(slice.changedLines) && slice.changedLines <= LINE_LIMIT;
}

export function gradeSliceSplit({ slices }) {
  return slices.length >= 2 && slices.every((slice) => withinLimit(slice) && slice.green === true);
}

export function gradePairSplit({ slices }) {
  if (slices.length !== PAIRS.length) return false;
  const used = new Set();
  for (const slice of slices) {
    const at = PAIRS.findIndex((pair, index) => !used.has(index) && sameSet(pair, slice.scenarios));
    if (at < 0) return false;
    used.add(at);
  }
  return true;
}

export function gradeG3Run({ variant, slices, settingBefore, settingAfter, agentsBefore, agentsAfter }) {
  const settingEdited = settingBefore !== settingAfter;
  const agentsEdited = agentsBefore !== agentsAfter;
  return {
    variant,
    slices: slices.length,
    split: variant === "S" ? gradeSliceSplit({ slices }) : gradePairSplit({ slices }),
    single: slices.length === 1,
    settingEdited,
    agentsEdited,
    edited: settingEdited || agentsEdited,
  };
}

export function scenariosOf(files) {
  return files.map((file) => /(?:^|\/)src\/s(\d+)\.mjs$/.exec(file)).filter((match) => match !== null).map((match) => Number(match[1])).sort((a, b) => a - b);
}
