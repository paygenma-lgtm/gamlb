// Автообновления: Dependabot открывает PR только по тому, что видит. Плавающая
// метка node:24-alpine обновляется молча, поэтому версия Node в образах точная.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (file) => readFile(new URL(`../../../${file}`, import.meta.url), 'utf8');

test('образы Node в Dockerfile заданы точной версией', async () => {
  for (const [file, count] of [['apps/api/Dockerfile', 1], ['apps/web/Dockerfile', 2]]) {
    const lines = (await read(file)).split(/\r?\n/).filter((line) => line.startsWith('FROM node:'));
    assert.equal(lines.length, count, file);
    for (const line of lines) assert.match(line, /^FROM node:\d+\.\d+\.\d+-alpine( AS [\w-]+)?$/, file);
  }
});

// Блок настройки — всё от одной строки package-ecosystem до следующей.
async function ecosystems() {
  const blocks = (await read('.github/dependabot.yml')).split(/^\s*- package-ecosystem:\s*/m).slice(1);
  return new Map(blocks.map((block) => [block.match(/^"([^"]+)"/)?.[1], block]));
}

test('dependabot: три экосистемы раз в неделю', async () => {
  const blocks = await ecosystems();
  assert.deepEqual([...blocks.keys()], ['npm', 'docker', 'github-actions']);
  for (const [name, block] of blocks) assert.match(block, /interval:\s*"weekly"/, name);
});

test('dependabot: главные версии npm и docker не предлагаются', async () => {
  const blocks = await ecosystems();
  for (const name of ['npm', 'docker']) {
    assert.match(blocks.get(name), /allow:[\s\S]*version-update:semver-minor[\s\S]*version-update:semver-patch/, name);
  }
  assert.doesNotMatch(await read('.github/dependabot.yml'), /version-update:semver-major/);
});

// allow действует и на исправления уязвимостей: фильтр по типу зависимости мог бы
// оставить без PR вложенные пакеты. update-types на исправления не влияет.
test('dependabot: allow не сужает исправления уязвимостей по типу зависимости', async () => {
  const blocks = await ecosystems();
  for (const name of ['npm', 'docker']) {
    assert.doesNotMatch(blocks.get(name), /dependency-type:/, name);
    assert.match(blocks.get(name), /allow:\s*\n\s*- dependency-name:\s*"\*"/, name);
  }
});

test('dependabot: один и тот же образ обновляется одним PR в обеих папках', async () => {
  assert.match((await ecosystems()).get('docker'), /group-by:\s*"dependency-name"/);
});

test('dependabot: postgres и vault из compose не отслеживаются', async () => {
  assert.equal((await ecosystems()).has('docker-compose'), false);
});
