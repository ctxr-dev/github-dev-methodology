const MISSING_ROW_MODULE = /\/rows-(?:deny|ask|ref|sentinel|file-tools)\.mjs$/;
const EMPTY_ROWS = "data:text/javascript,export const rows = [];";

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (error.code === "ERR_MODULE_NOT_FOUND" && MISSING_ROW_MODULE.test(specifier)) return { url: EMPTY_ROWS, shortCircuit: true };
    throw error;
  }
}
