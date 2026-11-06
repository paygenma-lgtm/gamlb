// Запуск хука надзора (D95): одна и та же командная строка работает в bash, cmd и PowerShell,
// поэтому в settings.json стоит `node .claude/hooks/guard-launch.mjs`, а не `pwsh … || exit 2`
// (в PowerShell `|| exit 2` недопустимо). Читает stdin среды и возвращает код проверки.
//
// Оболочки и терминал (строгий режим): вход отдаётся guard.ps1 (pwsh). Не удалось запустить pwsh или
// скрипт, pwsh не ответил за 20 секунд, либо код не 0 и не 2 — вызов блокируется (код 2, отказ при сбое).
//
// Read и Grep (мягкий режим `--soft`): проверка `.env` делается здесь же, в Node, без запуска pwsh
// (десятки миллисекунд вместо ~0,6 с: этих вызовов сотни за сессию). Правила те же, что у Test-EnvPath
// и ветки Read/Grep в guard.ps1; их паритет проверяет apps/api/tests/agent-guard-hook.test.mjs.
// Остальные инструменты в мягком режиме идут через guard.ps1, и сбой запуска их не блокирует,
// чтобы сломанный хук не запер сессию и защиту можно было снять правкой .claude/settings.json.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const soft = process.argv.includes('--soft');
const script = fileURLToPath(new URL('./guard.ps1', import.meta.url));

function stop(reason) {
  process.stderr.write(`[Надзор GAMLB, D95] Хук не смог проверить вызов, вызов заблокирован: ${reason}\n`);
  process.exit(2);
}

function launchFailed(reason) {
  if (soft) process.exit(0);
  stop(reason);
}

// Как в guard.ps1 (.NET): \w = [\p{L}\p{Mn}\p{Nd}\p{Pc}], $ совпадает и перед завершающим переводом строки.
const ENV_PATH = /(^|[\\/])\.env(\.(?!(?:example|sample|template)\n?$)[\p{L}\p{Mn}\p{Nd}\p{Pc}-]+)?\n?$/iu;
const ENV_GLOB = /(^|[\\/*])\.env(\.(?!example|sample|template)[\p{L}\p{Mn}\p{Nd}\p{Pc}-]+)?\n?$/iu;

function stringProp(obj, names) {
  for (const name of names) {
    const value = obj?.[name];
    if (typeof value === 'string' && value) return value;
  }
  return null;
}

/** Причина блокировки Read или Grep по пути и маске файлов; null — вызов допустим. */
function readGrepReason(toolInput) {
  const path = stringProp(toolInput, ['file_path', 'path']);
  if (path && ENV_PATH.test(path)) return 'чтение и вывод .env запрещены (AGENTS §6.4)';
  const glob = stringProp(toolInput, ['glob']);
  if (glob && ENV_GLOB.test(glob)) return 'поиск в .env запрещён (AGENTS §6.4)';
  return null;
}

let input = '';
try {
  input = readFileSync(0, 'utf8');
} catch {
  input = '';
}

if (soft) {
  let data = null;
  try {
    data = input.trim() ? JSON.parse(input) : null;
  } catch {
    data = null;
  }
  if (!data || typeof data.tool_name !== 'string' || !data.tool_name) stop('вход хука пуст, не разобран как JSON или в нём нет tool_name');
  if (data.tool_name === 'Read' || data.tool_name === 'Grep') {
    const reason = readGrepReason(data.tool_input);
    if (reason) {
      process.stderr.write(`[Надзор GAMLB, D95] Вызов заблокирован: ${reason}. Остановитесь и сообщите владельцу.\n`);
      process.exit(2);
    }
    process.exit(0);
  }
}

const run = spawnSync('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
  input,
  encoding: 'utf8',
  windowsHide: true,
  timeout: 20000
});

// Зависший pwsh не должен вешать вызов: по таймауту строгий режим блокирует, мягкий пропускает.
if (run.error) launchFailed(run.error.code === 'ETIMEDOUT' ? 'pwsh не ответил за 20 секунд' : 'не удалось запустить pwsh');
if (run.status === 0) process.exit(0);
if (run.status === 2) {
  process.stderr.write(run.stderr ?? '');
  process.exit(2);
}
launchFailed(`guard.ps1 завершился с кодом ${run.status === null ? 'сигнал' : run.status}`);
