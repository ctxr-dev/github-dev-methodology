export const FAILING_INPUT_LIMIT = 4096;

const TOO_LONG = "Calmer did not read the failing command because --command or --error is longer than 4,096 characters. Nothing was sent. Give the command name with its main arguments, and only the first line of the error.";

const isTooLong = (value) => typeof value === "string" && (value.length > 2 * FAILING_INPUT_LIMIT || (value.length > FAILING_INPUT_LIMIT && [...value].length > FAILING_INPUT_LIMIT));

export const failingInputProblem = ({ command, error }) => (isTooLong(command) || isTooLong(error) ? TOO_LONG : null);
