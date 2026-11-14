// Правила кэширования nginx для экрана древа и общих скриптов (этап A1).
//
//   1. Собранные файлы древа /tree/assets/* имеют хеш в имени и кэшируются на
//      год. Правило ^~ /tree отдаёт всё остальное с no-store, и без отдельного
//      блока бандл древа скачивался бы заново при каждом открытии.
//   2. csrf.js лежит в корне без хеша, как menu.js и session-guard.js: ему
//      нужно правило no-cache, а не годовой кэш общего правила для скриптов.
//   3. У /legal/ есть страница-вход, иначе адрес без имени файла открывал
//      главную страницу.
//
// Тест читает исходный текст конфигурации: nginx в тестовом прогоне не
// запускается. Тот же приём, что в api-client.test.mjs.
//
// Запуск: node --test apps/web/tests/nginx-cache.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

function read(relativePath) {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const conf = read('../nginx.conf');

// Тело блока location по его заголовку (без вложенных фигурных скобок).
function locationBody(header) {
  const start = conf.indexOf(header);
  assert.ok(start !== -1, 'в nginx.conf нет блока ' + header);
  const open = conf.indexOf('{', start);
  const close = conf.indexOf('}', open);
  return conf.slice(open + 1, close);
}

test('хешированные файлы древа кэшируются на год и помечены immutable', () => {
  const body = locationBody('location ^~ /tree/assets/');
  assert.match(body, /expires 1y;/, 'нет срока в один год');
  assert.match(body, /Cache-Control "public, immutable"/, 'нет immutable');
  assert.doesNotMatch(body, /no-store/, 'в блоке остался no-store');
  assert.match(body, /try_files \$uri =404;/, 'отсутствующий файл не должен подменяться страницей');
});

test('блок /tree/assets/ повторяет заголовки безопасности', () => {
  const body = locationBody('location ^~ /tree/assets/');
  for (const name of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy']) {
    assert.ok(body.includes(name), 'в блоке нет заголовка ' + name);
  }
});

test('страница древа по-прежнему не кэшируется', () => {
  const body = locationBody('location ^~ /tree {');
  assert.match(body, /Cache-Control "no-store"/, 'страница /tree потеряла no-store');
});

test('csrf.js входит в правило no-cache вместе с menu, header и session-guard', () => {
  const header = conf.match(/location ~\* \^\/\(([^)]*)\)\\\.js\$ \{/);
  assert.ok(header, 'нет правила для корневых скриптов без версии в имени');
  const names = header[1].split('|');
  for (const name of ['menu', 'header', 'csrf', 'session-guard']) {
    assert.ok(names.includes(name), 'в правило no-cache не входит ' + name);
  }
  assert.match(locationBody(header[0]), /no-cache, must-revalidate/, 'правило не отдаёт no-cache');
});

test('у адреса /legal/ есть страница-вход со ссылками на четыре документа', () => {
  const pagePath = '../legal/index.html';
  assert.ok(existsSync(new URL(pagePath, import.meta.url)), 'нет legal/index.html');
  const page = read(pagePath);
  for (const file of ['impressum', 'datenschutz', 'nutzungsbedingungen', 'kontakt']) {
    assert.ok(page.includes('/legal/' + file + '.html'), 'на странице нет ссылки на ' + file);
  }
  for (const lang of ['de', 'en', 'ru']) {
    assert.ok(page.includes('data-lang="' + lang + '"'), 'нет языкового блока ' + lang);
  }
});
