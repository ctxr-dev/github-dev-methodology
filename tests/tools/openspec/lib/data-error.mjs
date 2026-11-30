export class DataError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "DataError";
    this.problems = problems;
  }
}

export async function findingsOf(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof DataError) return error.problems;
    throw error;
  }
}

export async function settle(work) {
  try {
    return { value: await work(), problems: [] };
  } catch (error) {
    if (error instanceof DataError) return { value: undefined, problems: error.problems };
    throw error;
  }
}
