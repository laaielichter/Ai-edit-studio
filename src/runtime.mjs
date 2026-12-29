// The program that runs our .mjs files. That is Node, or inside the desktop app Electron, which only behaves like
// Node when this variable is set. Everything that writes a command for an agent has to include it.
export function nodeRuntime(versions = process.versions, execPath = process.execPath) {
  return { command: execPath, env: versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {} };
}
