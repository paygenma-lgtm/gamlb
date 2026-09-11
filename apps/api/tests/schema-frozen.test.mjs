// schema.sql зафиксирован.
//
// После первого применения на production начальная схема записана в
// schema_migrations под версией 000_schema.sql вместе со своей контрольной
// суммой. Любая правка файла после этого момента остановит все миграции:
// runner сравнивает сумму при каждом status и up.
//
// Поэтому изменения схемы вносятся только новыми файлами 005 и далее.
// Этот тест фиксирует сумму жёстко, чтобы правка была замечена сразу
// в репозитории, а не на сервере во время развёртывания.
//
// Запуск: node --test apps/api/tests/schema-frozen.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_FILE = path.resolve(HERE, '../data/schema.sql');

/**
 * Контрольная сумма зафиксирована на состоянии, которое уходит в production
 * как baseline 000_schema.sql. Менять эту строку нельзя: если сумма изменилась,
 * значит изменён сам файл, а он неизменяем.
 */
const FROZEN_CHECKSUM = '11afd93a46e0e4a42d7a38f9cf0cca7d3e8bdfcb5a14c61dc7a463ef4810e0f1';

const FAILURE_MESSAGE = [
  'schema.sql зафиксирован после production-baseline и изменяться не должен.',
  'Изменения схемы вносятся только файлами 005 и далее в apps/api/data/migrations.',
  '',
  'Если файл всё же изменён, у вас два пути:',
  '  1. вернуть его к прежнему состоянию и оформить правку новой миграцией;',
  '  2. если baseline на production ещё не применялся — обновить строку',
  '     FROZEN_CHECKSUM в этом тесте вместе с README миграций.',
  '',
  `Зафиксированная сумма: ${FROZEN_CHECKSUM}`
].join('\n');

test('schema.sql не изменялся после фиксации baseline', async () => {
  const text = await fs.readFile(SCHEMA_FILE, 'utf8');
  const actual = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  assert.equal(actual, FROZEN_CHECKSUM, `${FAILURE_MESSAGE}\n\nТекущая сумма:  ${actual}`);
});

test('зафиксированная сумма совпадает с той, что считает runner', async () => {
  const { checksumOf } = await import('../src/migrator.js');
  const text = await fs.readFile(SCHEMA_FILE, 'utf8');
  assert.equal(checksumOf(text), FROZEN_CHECKSUM,
    'runner и тест должны считать сумму одинаково, иначе фиксация бесполезна');
});
