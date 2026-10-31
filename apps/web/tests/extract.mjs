// Извлечение чистых функций виджета из apps/web/index.html.
//
// Виджет живёт одним файлом, и подключить его функции обычным импортом
// нельзя. Поэтому нужные объявления вырезаются по имени, с подсчётом
// фигурных скобок, и выполняются в отдельном контексте с заглушками
// вместо браузерного окружения.
//
// Так тесты проверяют ровно тот код, который уходит на сервер, а не его
// копию: расхождение между тестом и боевым файлом исключено.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = join(here, '..', 'index.html');

function extractBlock(source, startIndex) {
  const open = source.indexOf('{', startIndex);
  let depth = 0;
  let i = open;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(startIndex, i + 1);
    }
    i++;
  }
  throw new Error('незакрытый блок с позиции ' + startIndex);
}

function extractFunction(source, name) {
  const marker = 'function ' + name + '(';
  const at = source.indexOf(marker);
  if (at === -1) throw new Error('функция не найдена: ' + name);
  return extractBlock(source, at);
}

// Константа вида `const NAME = [...]` или `const NAME = {...}`.
function extractConst(source, name) {
  const marker = 'const ' + name + ' = ';
  const at = source.indexOf(marker);
  if (at === -1) throw new Error('константа не найдена: ' + name);
  const valueStart = at + marker.length;
  const first = source[valueStart];
  if (first === '[' || first === '{') {
    const closer = first === '[' ? ']' : '}';
    let depth = 0;
    let i = valueStart;
    while (i < source.length) {
      const ch = source[i];
      if (ch === first) depth++;
      else if (ch === closer) {
        depth--;
        if (depth === 0) return source.slice(at, i + 1) + ';';
      }
      i++;
    }
    throw new Error('незакрытая константа: ' + name);
  }
  const end = source.indexOf(';', valueStart);
  return source.slice(at, end + 1);
}

const STUBS = `
  const currentLang = 'ru';
  function escapeHtml(value) { return String(value === null || value === undefined ? '' : value); }
  function t(key) { return String(key); }
  function homeSilhouetteSvg() { return '<svg></svg>'; }
  var homeSettings = { genLimit: 5, showCousins: true, showGhosts: true };
  var homeTree = { collapsed: [], openLines: [], relationships: [], readOnly: false };
`;

/**
 * @param {{functions?: string[], constants?: string[]}} request
 * @returns {Record<string, unknown>} контекст с извлечёнными объявлениями
 */
export function loadWidget(request) {
  // \r\n → \n: в Windows-копии с core.autocrlf index.html читается с CRLF, а поиск блоков идёт по '\n'.
  const source = readFileSync(INDEX_PATH, 'utf8').replace(/\r\n/g, '\n');
  const parts = [STUBS];

  const names = [];
  (request.constants || []).forEach(name => {
    parts.push(extractConst(source, name));
    names.push(name);
  });
  (request.functions || []).forEach(name => {
    parts.push(extractFunction(source, name));
    names.push(name);
  });

  // Код выполняется в текущем окружении, а не в изолированном контексте:
  // объекты и массивы, пересекающие границу контекста, получают другие
  // прототипы, и строгое сравнение в тестах их не принимает. Плюс
  // объявления через const в отдельный контекст наружу не попадают вовсе.
  parts.push('return { ' + names.join(', ') + ' };');
  const factory = new Function(parts.join('\n\n'));
  return factory();
}

export function widgetSource() {
  return readFileSync(INDEX_PATH, 'utf8').replace(/\r\n/g, '\n');
}
