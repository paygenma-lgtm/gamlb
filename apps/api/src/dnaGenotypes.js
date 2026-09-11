// Второй этап конвейера ДНК: из сырого файла теста собирается компактный
// нормализованный набор генотипов, пригодный для сравнения двух тестов.
//
// Формат хранения — двоичный, по 6 байт на маркер: chr (uint8), position (uint32 LE),
// код генотипа (uint8). Записи отсортированы по (chr, position), поэтому сравнение
// двух наборов делается одним слиянием без загрузки в словари.
// Для 700 тыс. маркеров файл занимает около 4 МБ против 25 МБ исходного текста.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import readline from 'node:readline';
import { extractIfNeeded } from './dnaFile.js';

export const RECORD_SIZE = 6;
// Сравниваем только аутосомы: половые хромосомы наследуются иначе,
// и включение их в общий подсчёт сантиморганов исказит степень родства.
const MAX_AUTOSOME = 22;

const ALLELE_CODES = { A: 1, C: 2, G: 3, T: 4 };

// Генотип кодируется парой аллелей, отсортированной по алфавиту:
// AG и GA дают один и тот же код, поэтому порядок в выгрузке не важен.
// 0 — маркер не прочитан (--, NN, 00) либо содержит вставку/делецию (I/D).
export function encodeGenotype(raw) {
  const g = String(raw || '').trim().toUpperCase();
  if (g.length !== 2) return 0;
  const a = ALLELE_CODES[g[0]];
  const b = ALLELE_CODES[g[1]];
  if (!a || !b) return 0;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo * 8 + hi;
}

// Два генотипа полуидентичны, если у них есть хотя бы один общий аллель.
// Это и есть базовое условие общего сегмента (half-identical region).
export function isHalfIdentical(codeA, codeB) {
  if (!codeA || !codeB) return false;
  const a1 = Math.floor(codeA / 8), a2 = codeA % 8;
  const b1 = Math.floor(codeB / 8), b2 = codeB % 8;
  return a1 === b1 || a1 === b2 || a2 === b1 || a2 === b2;
}

function parseChromosome(value) {
  const v = String(value || '').trim().toUpperCase();
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= MAX_AUTOSOME) return n;
  return 0;
}

/**
 * Читает сырой файл (при необходимости распаковав его) и пишет нормализованный
 * набор в outPath. Возвращает { snpCount, chromosomes }.
 */
export async function buildGenotypeStore(rawPath, outPath) {
  const { filePath, workDir } = await extractIfNeeded(rawPath);
  const records = [];
  try {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    try {
      for await (const line of rl) {
        if (!line || line.startsWith('#')) continue;
        const cells = line.includes('\t') ? line.split('\t') : line.split(',');
        if (cells.length < 4) continue;
        const chr = parseChromosome(cells[1].replace(/"/g, ''));
        if (!chr) continue;
        const pos = Number(String(cells[2]).replace(/"/g, '').trim());
        if (!Number.isInteger(pos) || pos <= 0 || pos > 0xffffffff) continue;
        const code = encodeGenotype(String(cells[3]).replace(/"/g, ''));
        if (!code) continue;
        records.push({ chr, pos, code });
      }
    } finally {
      rl.close();
      stream.destroy();
    }
  } finally {
    if (workDir) await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }

  records.sort((a, b) => (a.chr - b.chr) || (a.pos - b.pos));
  const buf = Buffer.alloc(records.length * RECORD_SIZE);
  const chromosomes = new Set();
  records.forEach((r, i) => {
    const off = i * RECORD_SIZE;
    buf.writeUInt8(r.chr, off);
    buf.writeUInt32LE(r.pos, off + 1);
    buf.writeUInt8(r.code, off + 5);
    chromosomes.add(r.chr);
  });
  await fsp.writeFile(outPath, buf);
  return { snpCount: records.length, chromosomes: chromosomes.size };
}

export async function readGenotypeStore(storePath) {
  const buf = await fsp.readFile(storePath);
  return buf;
}
