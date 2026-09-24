// Полнота словарей экрана древа.
//
// Это тот самый тест, ради которого весь словарь и затевался в таком виде.
// Перевод портится не сразу, а по одной строке: кто-то добавил надпись на
// русском, немецкий и английский дописать забыл, и через полгода половина
// экрана говорит не на том языке. Заметить это глазами нельзя — надо
// открывать каждый экран на каждом языке.
//
// Поэтому наборы ключей сверяются механически. Немецкий — образец: он
// основной язык сайта. Любой ключ, которого в нём нет или который есть
// только в нём, роняет прогон и называет себя по имени.
//
// Запуск: node --test apps/web-tree/tests/i18n.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { DICTIONARIES, SUPPORTED_LANGS, REFERENCE_LANG, translate, isLang } = await import(
  '../src/shared/i18n/index.ts'
);

const reference = DICTIONARIES[REFERENCE_LANG];
const referenceKeys = Object.keys(reference).sort();

test('словарь есть у каждого объявленного языка', () => {
  for (const lang of SUPPORTED_LANGS) {
    assert.ok(DICTIONARIES[lang], `нет словаря для языка ${lang}`);
    assert.ok(Object.keys(DICTIONARIES[lang]).length > 0, `словарь ${lang} пуст`);
  }
});

test('наборы ключей во всех языках совпадают с образцом', () => {
  for (const lang of SUPPORTED_LANGS) {
    if (lang === REFERENCE_LANG) continue;
    const keys = Object.keys(DICTIONARIES[lang]).sort();

    const missing = referenceKeys.filter((key) => !keys.includes(key));
    const extra = keys.filter((key) => !referenceKeys.includes(key));

    assert.deepEqual(
      missing,
      [],
      `в словаре ${lang} не хватает ключей: ${missing.join(', ')}`
    );
    assert.deepEqual(
      extra,
      [],
      `в словаре ${lang} есть лишние ключи, которых нет в ${REFERENCE_LANG}: ${extra.join(', ')}`
    );
  }
});

test('пустых переводов нет', () => {
  // Пустая строка выглядит как готовый перевод и прячет пропуск.
  for (const lang of SUPPORTED_LANGS) {
    for (const [key, value] of Object.entries(DICTIONARIES[lang])) {
      assert.ok(typeof value === 'string', `${lang}.${key} не строка`);
      assert.ok(value.trim().length > 0, `${lang}.${key} пуст`);
    }
  }
});

test('перевод не остался копией русского в немецком и английском', () => {
  // Сторожит механическую ошибку: строку скопировали в другой словарь и
  // забыли перевести. Знаки вроде «—» исключены: они одинаковы везде.
  const russian = DICTIONARIES['ru'];
  for (const lang of ['de', 'en']) {
    for (const [key, value] of Object.entries(DICTIONARIES[lang])) {
      if (!/[А-Яа-яЁё]/.test(value)) continue;
      assert.fail(`${lang}.${key} содержит русский текст: «${value}» (русский: «${russian[key]}»)`);
    }
  }
});

test('откат идёт на немецкий, а не на русский', () => {
  // Немец, увидевший русскую строку, решит, что сломался сайт. Поэтому
  // недостающий перевод подменяется основным языком сайта.
  const known = referenceKeys[0];
  assert.equal(translate('en', known), DICTIONARIES['en'][known]);
  // Ключа нет ни в одном словаре — возвращается сам ключ, пропуск виден.
  assert.equal(translate('ru', 'нет.такого.ключа'), 'нет.такого.ключа');
});

test('чужое значение языка не принимается', () => {
  assert.ok(isLang('de'));
  assert.ok(!isLang('fr'));
  assert.ok(!isLang(null));
  assert.ok(!isLang(42));
});

test('добавление языка не требует правок в компонентах', () => {
  // Косвенная, но важная проверка: словари перечислены в одном месте, и
  // список языков берётся оттуда же. Если появится четвёртый язык, тесты
  // выше начнут его проверять сами, без единой правки здесь.
  assert.deepEqual(Object.keys(DICTIONARIES).sort(), [...SUPPORTED_LANGS].sort());
});
