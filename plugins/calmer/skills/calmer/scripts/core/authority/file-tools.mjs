const FILE_TOOLS = new Set(["edit", "write", "multiedit", "notebookedit", "apply_patch"]);

export const isFileTool = (tool) => typeof tool === "string" && FILE_TOOLS.has(tool.toLowerCase());
