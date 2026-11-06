// Хук надзора «.claude/hooks/guard.ps1» (D95): его собственный тест на PowerShell запускается из общего прогона.
// Без pwsh на машине тест пропускается и сообщает об этом.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const probe = spawnSync('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'], { encoding: 'utf8' });
const hasPwsh = !probe.error && probe.status === 0;

test('guard.test.ps1: запрещённые команды блокируются, разрешённые проходят, при сбое хука вызов блокируется', { skip: !hasPwsh && 'pwsh не найден' }, () => {
  const run = spawnSync('pwsh', ['-NoProfile', '-File', '.claude/hooks/guard.test.ps1'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /ошибок: 0/);
});

test('settings.json: хук на оболочки и терминал строгий, на Read и Grep мягкий; команда одинакова для bash, cmd и PowerShell', () => {
  const settings = JSON.parse(readFileSync(new URL('../../../.claude/settings.json', import.meta.url), 'utf8'));
  const [shells, reads] = settings.hooks.PreToolUse;
  for (const tool of ['Bash', 'PowerShell', 'mcp__terminal__']) assert.ok(shells.matcher.includes(tool), tool);
  for (const tool of ['Read', 'Grep']) assert.ok(reads.matcher.includes(tool), tool);
  assert.ok(!reads.matcher.includes('Bash') && !reads.matcher.includes('PowerShell'));
  assert.equal(shells.hooks[0].command, 'node .claude/hooks/guard-launch.mjs');
  // Мягкий режим: сломанный хук не запирает чтение, а значит защиту можно снять правкой настроек.
  assert.equal(reads.hooks[0].command, 'node .claude/hooks/guard-launch.mjs --soft');
  // В PowerShell `|| exit 2` недопустимо (exit после || не команда): такая строка сделала бы хук бесполезным.
  for (const entry of settings.hooks.PreToolUse) assert.doesNotMatch(entry.hooks[0].command, /\|\|/);
});

// Запуск настоящего launcher'а: stdin → код выхода, как вызывает среда. PATH без pwsh имитирует сбой запуска.
function launch(json, { soft = false, noPwsh = false } = {}) {
  const env = noPwsh ? { ...process.env, PATH: '' } : process.env;
  const args = ['.claude/hooks/guard-launch.mjs', ...(soft ? ['--soft'] : [])];
  return spawnSync(process.execPath, args, { cwd: root, input: json, encoding: 'utf8', env });
}

test('guard-launch.mjs: запрет и пропуск идут от guard.ps1, при сбое запуска строгий режим блокирует, мягкий пропускает', { skip: !hasPwsh && 'pwsh не найден' }, () => {
  const block = JSON.stringify({ tool_name: 'PowerShell', tool_input: { command: 'git reset --hard' } });
  const allow = JSON.stringify({ tool_name: 'PowerShell', tool_input: { command: 'git status' } });
  const env = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'C:\\GAMLB\\.env' } });
  const blocked = launch(block);
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /Надзор GAMLB/);
  assert.equal(launch(allow).status, 0);
  assert.equal(launch(env, { soft: true }).status, 2, '.env в мягком режиме блокируется (проверка в Node, как у guard.ps1)');
  assert.equal(launch(allow, { soft: true }).status, 0);
  // Сбой запуска pwsh: оболочки блокируются, Read и Grep нет.
  const brokenStrict = launch(allow, { noPwsh: true });
  assert.equal(brokenStrict.status, 2);
  assert.match(brokenStrict.stderr, /заблокирован/);
  assert.equal(launch(allow, { soft: true, noPwsh: true }).status, 0);
  // Пустой вход: guard.ps1 отказывает при сбое (код 2).
  assert.equal(launch('').status, 2);
});

// Read и Grep проверяются в самом launcher'е (без pwsh, быстро). Те же случаи прогоняются через guard.ps1:
// решение в Node и в PowerShell обязано совпадать.
const readGrepCases = [
  { tool: 'Read', input: { file_path: 'C:\\GAMLB\\.env' }, block: true },
  { tool: 'Read', input: { file_path: '/srv/app/.env.local' }, block: true },
  { tool: 'Read', input: { file_path: '/srv/app/.env.production' }, block: true },
  { tool: 'Read', input: { file_path: 'C:\\GAMLB\\.env.example' }, block: false },
  { tool: 'Read', input: { file_path: 'C:\\GAMLB\\.env.sample' }, block: false },
  { tool: 'Read', input: { file_path: 'C:\\GAMLB\\.env.template' }, block: false },
  { tool: 'Read', input: { file_path: 'C:\\GAMLB\\AGENTS.md' }, block: false },
  { tool: 'Read', input: { file_path: 'C:\\GAMLB\\apps\\api\\src\\env.js' }, block: false },
  { tool: 'Read', input: { file_path: 'C:\\Данные\\отчёт.txt' }, block: false },
  { tool: 'Grep', input: { path: 'C:\\GAMLB\\.env' }, block: true },
  { tool: 'Grep', input: { path: 'C:\\GAMLB\\apps' }, block: false },
  { tool: 'Grep', input: { path: 'C:\\GAMLB', glob: '**/.env' }, block: true },
  { tool: 'Grep', input: { path: 'C:\\GAMLB', glob: '**/.env.production' }, block: true },
  { tool: 'Grep', input: { path: 'C:\\GAMLB', glob: '**/.env.example' }, block: false },
  { tool: 'Grep', input: { path: 'C:\\GAMLB', glob: '*.js' }, block: false },
  { tool: 'Read', input: {}, block: false },
  // Расхождения .NET и JS, из-за которых паритет мог нарушаться: буквы Юникода после .env. и перевод строки в конце.
  { tool: 'Read', input: { file_path: 'C:\\x\\.env.секрет' }, block: true },
  { tool: 'Read', input: { file_path: 'C:\\x\\.env.ключ2' }, block: true },
  { tool: 'Read', input: { file_path: '/srv/app/.env\n' }, block: true },
  { tool: 'Read', input: { file_path: '/srv/app/.env.example\n' }, block: false },
  { tool: 'Grep', input: { path: 'C:\\GAMLB', glob: '**/.env.ключ' }, block: true },
  // Класс \w в .NET: комбинирующие знаки (NFD) входят, «²» (No) не входит.
  { tool: 'Read', input: { file_path: '/x/.env.e\u0301' }, block: true },
  { tool: 'Read', input: { file_path: '/x/.env.\u00b2' }, block: false }
];

test('Read и Grep: launcher решает в Node и без pwsh; решение совпадает с guard.ps1', { skip: !hasPwsh && 'pwsh не найден' }, () => {
  for (const c of readGrepCases) {
    const json = JSON.stringify({ tool_name: c.tool, tool_input: c.input });
    const fast = launch(json, { soft: true, noPwsh: true });
    assert.equal(fast.status, c.block ? 2 : 0, `${c.tool} ${JSON.stringify(c.input)}: launcher без pwsh`);
    const viaPs = launch(json, { soft: false });
    assert.equal(viaPs.status, c.block ? 2 : 0, `${c.tool} ${JSON.stringify(c.input)}: guard.ps1`);
    if (c.block) assert.match(fast.stderr, /Надзор GAMLB.*\.env/);
  }
  // Сломанный вход в мягком режиме не пропускается молча.
  assert.equal(launch('', { soft: true, noPwsh: true }).status, 2);
  assert.equal(launch('{не json', { soft: true, noPwsh: true }).status, 2);
  assert.equal(launch('{"tool_input":{}}', { soft: true, noPwsh: true }).status, 2);
});

test('определение подагента nadziratel есть и работает только на чтение', () => {
  const text = readFileSync(new URL('../../../.claude/agents/nadziratel.md', import.meta.url), 'utf8');
  assert.match(text, /^name: nadziratel$/m);
  assert.match(text, /^tools: Read, Grep, Glob$/m);
  assert.match(text, /ОТКЛОНЕНИЙ НЕТ/);
  assert.match(text, /ОСТАНОВИТЬ/);
});
