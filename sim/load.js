// Reads the PLC source files, from disk in Node or over HTTP in the browser.
export async function loadPlc(read) {
  const project = JSON.parse(await read('project.json'));
  const files = await Promise.all(project.files.map(async (name) => ({ name, text: await read(name) })));
  return { project, files };
}
export async function loadPlcFromDisk() {
  const { readFile } = await import('node:fs/promises');
  return loadPlc((n) => readFile(new URL(`../plc/${n}`, import.meta.url), 'utf8'));
}
