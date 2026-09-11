// Распаковка и разбор сырых файлов ДНК-тестов (raw data).
// Первый этап конвейера: определить формат файла, посчитать маркеры и понять,
// содержит ли файл данные Y-хромосомы. Сама гаплогруппа здесь НЕ определяется —
// для этого нужен справочник дерева Y-SNP (вопрос лицензии решается отдельно).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const EXTRACT_TIMEOUT_MS = 120000;
// Распакованный файл генотипа — это 100–250 МБ текста. Читаем потоком построчно,
// в память целиком не поднимаем; но верхнюю границу всё равно ставим.
const MAX_UNPACKED_BYTES = 600 * 1024 * 1024;

export const CONTAINER_ZIP = 'zip';
export const CONTAINER_RAR = 'rar';
export const CONTAINER_GZIP = 'gzip';
export const CONTAINER_PLAIN = 'plain';

// Определение упаковки по сигнатуре первых байтов, а не по расширению:
// пользователи переименовывают файлы, расширению доверять нельзя.
export async function detectContainer(filePath) {
  const fh = await fsp.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(8);
    const { bytesRead } = await fh.read(buf, 0, 8, 0);
    if (bytesRead >= 4) {
      if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)) return CONTAINER_ZIP;
      if (buf.slice(0, 4).toString('latin1') === 'Rar!') return CONTAINER_RAR;
      if (buf[0] === 0x1f && buf[1] === 0x8b) return CONTAINER_GZIP;
    }
    return CONTAINER_PLAIN;
  } finally {
    await fh.close();
  }
}

async function hasCommand(cmd) {
  try { await run('which', [cmd]); return true; } catch { return false; }
}

// Из распакованного каталога берём самый крупный текстовый файл —
// в архивах компаний рядом с данными лежат readme/лицензии малого размера.
async function pickLargestFile(dir) {
  const found = [];
  async function walk(current) {
    for (const entry of await fsp.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) { await walk(full); continue; }
      if (!entry.isFile()) continue;
      if (entry.name.startsWith('.') || entry.name.startsWith('__MACOSX')) continue;
      const st = await fsp.stat(full);
      found.push({ full, size: st.size });
    }
  }
  await walk(dir);
  found.sort((a, b) => b.size - a.size);
  return found[0] || null;
}

/**
 * Распаковывает файл при необходимости.
 * Возвращает { filePath, workDir } — workDir нужно удалить после разбора.
 */
export async function extractIfNeeded(filePath) {
  const container = await detectContainer(filePath);
  if (container === CONTAINER_PLAIN) return { filePath, workDir: null, container };

  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'gamlb-dna-'));
  try {
    if (container === CONTAINER_GZIP) {
      const out = path.join(workDir, 'data.txt');
      await new Promise((resolve, reject) => {
        const rs = fs.createReadStream(filePath);
        const ws = fs.createWriteStream(out);
        rs.on('error', reject); ws.on('error', reject); ws.on('finish', resolve);
        rs.pipe(zlib.createGunzip()).on('error', reject).pipe(ws);
      });
      return { filePath: out, workDir, container };
    }

    if (container === CONTAINER_ZIP) {
      if (!(await hasCommand('unzip'))) { const e = new Error('UNZIP_UNAVAILABLE'); e.status = 500; throw e; }
      await run('unzip', ['-o', '-qq', filePath, '-d', workDir], { timeout: EXTRACT_TIMEOUT_MS, maxBuffer: 1024 * 1024 });
    } else if (container === CONTAINER_RAR) {
      // unrar есть не во всех сборках образа, поэтому предусмотрен запасной путь через 7z.
      if (await hasCommand('unrar')) {
        await run('unrar', ['x', '-o+', '-inul', filePath, workDir + path.sep], { timeout: EXTRACT_TIMEOUT_MS, maxBuffer: 1024 * 1024 });
      } else if (await hasCommand('7z')) {
        await run('7z', ['x', '-y', '-o' + workDir, filePath], { timeout: EXTRACT_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 });
      } else {
        const e = new Error('RAR_UNSUPPORTED'); e.status = 400; throw e;
      }
    }

    const picked = await pickLargestFile(workDir);
    if (!picked) { const e = new Error('ARCHIVE_EMPTY'); e.status = 400; throw e; }
    if (picked.size > MAX_UNPACKED_BYTES) { const e = new Error('FILE_TOO_LARGE'); e.status = 400; throw e; }
    return { filePath: picked.full, workDir, container };
  } catch (err) {
    await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

// Компания определяется по строкам-комментариям в начале файла, а при их
// отсутствии — по составу колонок заголовка.
function detectVendor(headerLines) {
  const head = headerLines.join('\n').toLowerCase();
  if (head.includes('23andme')) return '23andMe';
  if (head.includes('ancestrydna') || head.includes('ancestry.com')) return 'AncestryDNA';
  if (head.includes('myheritage')) return 'MyHeritage';
  if (head.includes('family tree dna') || head.includes('familytreedna') || head.includes('ftdna')) return 'FamilyTreeDNA';
  if (head.includes('living dna') || head.includes('livingdna')) return 'LivingDNA';
  if (head.includes('tellmegen')) return 'TellMeGen';
  return null;
}

function splitRow(line) {
  const raw = line.includes('\t') ? line.split('\t') : line.split(',');
  return raw.map(cell => cell.trim().replace(/^"(.*)"$/, '$1'));
}

// В разных выгрузках Y-хромосома обозначается по-разному: буквой Y (23andMe,
// MyHeritage) или номером 24 (AncestryDNA).
function isYChromosome(value) {
  const v = String(value || '').trim().toUpperCase();
  return v === 'Y' || v === '24';
}

function isNoCall(genotype) {
  const g = String(genotype || '').trim().toUpperCase();
  return g === '' || g === '--' || g === '00' || g === 'NN' || g === '.' || g === '0';
}

/**
 * Потоково читает файл генотипа и собирает статистику.
 * Возвращает { vendor, delimiter, totalSnps, ySnps, yCalled, sampleY, malformed }.
 */
export async function analyzeGenotypeFile(filePath) {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  const headerLines = [];
  let headerSeen = false;
  let totalSnps = 0, ySnps = 0, yCalled = 0, malformed = 0;
  const sampleY = [];

  try {
    for await (const line of rl) {
      if (!line) continue;
      if (line.startsWith('#')) { if (headerLines.length < 30) headerLines.push(line); continue; }

      const cells = splitRow(line);
      if (cells.length < 4) { malformed++; continue; }

      // Строка заголовка колонок (rsid / chromosome / position / genotype).
      if (!headerSeen && /^(rsid|rs id|snp|identifier)$/i.test(cells[0])) {
        headerSeen = true;
        if (headerLines.length < 30) headerLines.push(line);
        continue;
      }

      totalSnps++;
      if (!isYChromosome(cells[1])) continue;
      ySnps++;
      const genotype = cells[3];
      if (isNoCall(genotype)) continue;
      yCalled++;
      if (sampleY.length < 5) sampleY.push({ rsid: cells[0], position: cells[2], genotype });
    }
  } finally {
    rl.close();
    stream.destroy();
  }

  return {
    vendor: detectVendor(headerLines),
    totalSnps,
    ySnps,
    yCalled,
    malformed,
    sampleY
  };
}

// Порог, ниже которого определять гаплогруппу бессмысленно: у автосомных чипов
// Y-маркеров немного, а часть из них неинформативна филогенетически.
export const MIN_Y_CALLS_FOR_HAPLOGROUP = 100;

/**
 * Полный первый этап: распаковать (zip/rar/gz), разобрать, вернуть отчёт.
 * Гаплогруппу не считает — сообщает, возможен ли расчёт в принципе.
 */
export async function inspectRawDnaFile(filePath) {
  const { filePath: dataPath, workDir, container } = await extractIfNeeded(filePath);
  try {
    const stats = await analyzeGenotypeFile(dataPath);
    const status = stats.totalSnps === 0 ? 'UNRECOGNIZED'
      : stats.yCalled === 0 ? 'NO_Y_DATA'
      : stats.yCalled < MIN_Y_CALLS_FOR_HAPLOGROUP ? 'Y_TOO_SPARSE'
      : 'Y_READY';
    return { container, status, ...stats };
  } finally {
    if (workDir) await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
