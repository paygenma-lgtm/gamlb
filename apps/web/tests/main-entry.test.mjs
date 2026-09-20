// Точка входа кабинета монтируется.
//
// 20.09.2026 боевой /app.html показывал белый экран: main.jsx вызывал
// createRoot, а импорт из 'react-dom/client' потерялся при разборе файла
// на модули. Сборка Vite такое не ловит — идентификатор становится
// глобальным и падает только в браузере. Тест читает исходник и требует,
// чтобы каждый вызов createRoot был обеспечен импортом.
//
// Запуск: node --test apps/web/tests/main-entry.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../src');

for (const file of ['main.jsx', 'admin.jsx']) {
  test(`${file}: createRoot импортирован из react-dom/client`, async () => {
    const text = await fs.readFile(path.join(SRC, file), 'utf8');
    if (!/\bcreateRoot\(/.test(text)) return;
    assert.match(text, /import\s*\{[^}]*\bcreateRoot\b[^}]*\}\s*from\s*['"]react-dom\/client['"]/,
      `${file} вызывает createRoot, но не импортирует его — в браузере это белый экран`);
  });
}
