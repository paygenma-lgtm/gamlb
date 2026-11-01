import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dnaTexts } from '../src/features/dna/dnaTexts.js';

// Подпись под результатом сравнения должна описывать действующее правило сегмента
// (apps/api/src/dnaMatcher.js, версия 3): 7 сМ, не менее 400 идентичных позиций
// в цепочках по 50 и более, не более одного несовпадения между цепочками, разрыв
// более 1 Мб прерывает участок.
const EXPECTED = {
  de: { chain: 'Ketten', mismatch: 'Abweichung', gap: '1 Mb', method: 'Heuristisches Verfahren' },
  en: { chain: 'chains', mismatch: 'mismatch', gap: '1 Mb', method: 'Heuristic method' },
  ru: { chain: 'цепочках', mismatch: 'несовпадения', gap: '1 Мб', method: 'Метод эвристический' }
};

test('подпись порогов описывает правило 50/1/400 на всех трёх языках', () => {
  for (const [lang, words] of Object.entries(EXPECTED)) {
    const text = dnaTexts[lang]['dna-threshold-note'];
    assert.equal(typeof text, 'string', lang);
    assert.doesNotMatch(text, /700/, `${lang}: старый порог 700 остался в тексте`);
    for (const part of ['7', '400', '50', words.chain, words.mismatch, words.gap, words.method]) {
      assert.ok(text.includes(part), `${lang}: в подписи нет «${part}»: ${text}`);
    }
  }
});

test('подпись порогов не содержит двух несовпадений суммарно', () => {
  assert.doesNotMatch(dnaTexts.de['dna-threshold-note'], /zwei Abweichungen/i);
  assert.doesNotMatch(dnaTexts.en['dna-threshold-note'], /two mismatches/i);
  assert.doesNotMatch(dnaTexts.ru['dna-threshold-note'], /два несовпадения|двух несовпадений/i);
});
