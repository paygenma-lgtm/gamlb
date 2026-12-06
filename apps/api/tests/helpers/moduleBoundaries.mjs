// Разбор границ модулей для module-boundaries.test.mjs.
import fs from 'node:fs/promises';
import path from 'node:path';

const SRC = new URL('../../src/', import.meta.url);
const read = async (relativePath) => (await fs.readFile(new URL(relativePath, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const json = async (relativePath) => JSON.parse(await read(relativePath));

// { «путь относительно src»: текст }
export async function readSources(dir = SRC) {
  const sources = {};
  for (const entry of await fs.readdir(dir, { recursive: true })) {
    const file = entry.split(path.sep).join('/');
    if (/\.[cm]?js$/.test(file)) sources[file] = (await fs.readFile(new URL(file, dir), 'utf8')).replace(/\r\n/g, '\n');
  }
  return sources;
}

export async function loadMaps() {
  const ownership = await json('../../../../ownership.json');
  return {
    moduleOf: await json('../fixtures/module-map.json'),
    baseline: await json('../fixtures/module-boundaries-baseline.json'),
    modules: ownership.modules,
    tables: ownership.tables
  };
}

// Имя таблицы: можно со схемой и в двойных кавычках.
const NAME = String.raw`(?:only\s+)?(?:"?[a-z_][a-z0-9_]*"?\.)?"?([a-z_][a-z0-9_]*)"?`;
const WRITE = new RegExp(String.raw`\b(?:insert\s+into|merge\s+into|update|delete\s+from|truncate(?:\s+table)?)\s+` + NAME, 'gi');
const COPY = new RegExp(String.raw`\bcopy\s+` + NAME + String.raw`(?:\s*\([^)]*\))?\s+from\b`, 'gi');
const READ = new RegExp(String.raw`(?<!\bdelete\s+)\b(?:from|join|using)\s+` + NAME, 'gi');
// Следующая таблица списка «a [as x], b».
const NEXT = new RegExp(String.raw`(?:\s+(?:as\s+)?[a-z_][a-z0-9_]*)?\s*,\s*` + NAME, 'iy');
const IMPORT = /(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])(\.[^'"`]+)\1/g;

// Комментарии, начатые с начала строки (блочные и //), в разбор не идут.
const withoutComments = (text) => text.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '')
  .split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');

// Таблицы, названные шаблоном; у чтения и truncate — вместе с остальными таблицами списка.
function* tableNames(code, pattern) {
  for (const match of code.matchAll(pattern)) {
    yield match[1];
    if (pattern !== READ && !/^truncate/i.test(match[0])) continue;
    NEXT.lastIndex = match.index + match[0].length;
    for (let next = NEXT.exec(code); next; next = NEXT.exec(code)) yield next[1];
  }
}

// Нарушения: запись и чтение таблицы чужого модуля; импорт файла чужого модуля.
// Разрешены импорты инфраструктуры, публичных интерфейсов (*Public.js) и сборка в server.js.
export function scanBoundaries({ sources, moduleOf, tables }) {
  const found = { foreignWrites: new Set(), foreignReads: new Set(), moduleImports: new Set() };
  for (const [file, text] of Object.entries(sources)) {
    const code = withoutComments(text);
    const own = moduleOf[file];
    for (const [kind, pattern] of [['foreignWrites', WRITE], ['foreignWrites', COPY], ['foreignReads', READ]]) {
      for (const name of tableNames(code, pattern)) {
        const table = name.toLowerCase();
        if (Object.hasOwn(tables, table) && tables[table].owner !== own) found[kind].add(`${file}:${table}`);
      }
    }
    if (file === 'server.js') continue;
    for (const match of code.matchAll(IMPORT)) {
      const target = path.posix.join(path.posix.dirname(file), match[2]);
      if (!Object.hasOwn(sources, target)) continue;
      if (moduleOf[target] !== own && moduleOf[target] !== 'infrastructure' && !target.endsWith('Public.js')) {
        found.moduleImports.add(`${file}>${target}`);
      }
    }
  }
  return Object.fromEntries(Object.entries(found).map(([kind, set]) => [kind, [...set].sort()]));
}
