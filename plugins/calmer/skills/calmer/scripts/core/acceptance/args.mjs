export function parseFlags(args, { values = [], switches = [] }) {
  const options = {};
  const positional = [];
  const problems = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (values.includes(arg)) {
      if (index + 1 >= args.length || args[index + 1].startsWith("--")) problems.push(`${arg} needs a value`);
      else options[arg.slice(2)] = args[(index += 1)];
    } else if (switches.includes(arg)) options[arg.slice(2)] = true;
    else if (arg.startsWith("-") && arg !== "-") problems.push(`${arg} is not a flag of this command`);
    else positional.push(arg);
  }
  return { options, positional, problems };
}

export function configValue(ctx, key, fallback) {
  try {
    const found = typeof ctx.config === "function" ? ctx.config(key) : ctx.config?.[key];
    return found === undefined || found === null ? fallback : found;
  } catch {
    return fallback;
  }
}
