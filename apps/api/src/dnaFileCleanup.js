import fs from 'node:fs/promises';
import path from 'node:path';
const GENOTYPE_FILE = /^geno-protected-v1-g[^\\/]+\.enc$/i;
export async function removeDnaDerivedFiles(filePaths) {
  const candidates = new Set((Array.isArray(filePaths) ? filePaths : [filePaths]).filter(filePath => filePath && GENOTYPE_FILE.test(path.basename(filePath))));
  for (const filePath of [...candidates]) {
    if (!GENOTYPE_FILE.test(path.basename(filePath))) continue;
    const base = path.basename(filePath), dir = path.dirname(filePath);
    for (const name of await fs.readdir(dir).catch(() => [])) if (name === base || (name.startsWith(base + '.invalid-') && name.endsWith('.enc'))) candidates.add(path.join(dir, name));
  }
  let removed = 0;
  for (const filePath of candidates) try { await fs.rm(filePath, { force: true }); removed++; } catch (error) { console.error('Не удалось удалить файл ДНК:', filePath, error.message); }
  return removed;
}
