import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { relationGroupOfKey, compareVerdict } from '../src/features/dna/dnaModel.js';

// Слова родства по браку (apps/api/src/treeTools.js, relationKeyFromPath) должны быть переведены
// на DE, EN и RU: без ключа интерфейс показывает немецкий текст или сам ключ.
const WORDS = {
  'rel-son-in-law': ['Schwiegersohn', 'Son-in-law', 'Зять'],
  'rel-daughter-in-law': ['Schwiegertochter', 'Daughter-in-law', 'Сноха'],
  'rel-wifes-father': ['Schwiegervater', 'Father-in-law', 'Тесть'],
  'rel-wifes-mother': ['Schwiegermutter', 'Mother-in-law', 'Тёща'],
  'rel-husbands-father': ['Schwiegervater', 'Father-in-law', 'Свёкор'],
  'rel-husbands-mother': ['Schwiegermutter', 'Mother-in-law', 'Свекровь'],
  'rel-wifes-brother': ['Schwager', 'Brother-in-law', 'Шурин'],
  'rel-wifes-sister': ['Schwägerin', 'Sister-in-law', 'Свояченица'],
  'rel-husbands-brother': ['Schwager', 'Brother-in-law', 'Деверь'],
  'rel-husbands-sister': ['Schwägerin', 'Sister-in-law', 'Золовка'],
  'rel-brothers-wife': ['Schwägerin', 'Sister-in-law', 'Невестка'],
  'rel-sisters-husband': ['Schwager', 'Brother-in-law', 'Зять']
};
const source = fs.readFile(fileURLToPath(new URL('../src/i18n.jsx', import.meta.url)), 'utf8');

test('каждое слово родства по браку есть в трёх словарях с верным переводом', async () => {
  const text = await source;
  for (const [key, [de, en, ru]] of Object.entries(WORDS)) {
    assert.equal(text.split(`'${key}':`).length - 1, 3, `${key}: ровно по одному ключу на язык`);
    for (const value of [de, en, ru]) assert.ok(text.includes(`'${key}': '${value}'`), `${key}: нет «${value}»`);
  }
});

test('слова родства по браку не считаются кровными: группа «дальнее», вердикт сравнения «не определено»', () => {
  for (const key of Object.keys(WORDS)) {
    assert.equal(relationGroupOfKey(key), 'distant', key);
    assert.equal(compareVerdict({ treeRelationKey: key, dnaRelationKey: 'dna-rel-remote' }), 'unknown', key);
  }
});
