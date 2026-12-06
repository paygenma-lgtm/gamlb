// Политика содержимого (CSP) в nginx.conf — задача 18 плана, этап 3.
//
// Пока политика только в режиме Report-Only: браузер ничего не блокирует.
// Тест следит за тремя вещами:
//   1. заголовок остаётся Report-Only — блокирующий режим включается
//      отдельным решением владельца, а не случайной правкой;
//   2. заголовок повторён в каждом блоке, который повторяет заголовки
//      безопасности (add_header внутри location отменяет заголовки выше);
//   3. политика пускает Google Identity Services (адреса из документации Google)
//      и закрывает object-src.
//
// Тест читает исходный текст конфигурации: nginx в тестовом прогоне не
// запускается. Тот же приём, что в nginx-cache.test.mjs.
//
// Запуск: node --test apps/web/tests/nginx-csp.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const conf = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8');

function policy() {
  const m = conf.match(/map \$uri \$gamlb_csp_report_only \{\s*default "([^"]+)";/);
  assert.ok(m, 'в nginx.conf нет map с политикой $gamlb_csp_report_only');
  return m[1];
}

function directive(name) {
  const item = policy().split(';').map((s) => s.trim()).find((s) => s.startsWith(name + ' '));
  assert.ok(item, 'в политике нет директивы ' + name);
  return item.split(/\s+/).slice(1);
}

test('политика только в режиме Report-Only, блокирующего заголовка нет', () => {
  assert.doesNotMatch(
    conf,
    /add_header\s+Content-Security-Policy\s/,
    'найден блокирующий Content-Security-Policy: включать его только по решению владельца',
  );
  assert.match(conf, /add_header Content-Security-Policy-Report-Only \$gamlb_csp_report_only always;/);
});

test('заголовок есть везде, где повторены заголовки безопасности', () => {
  const withSecurity = (conf.match(/add_header Permissions-Policy /g) || []).length;
  const withCsp = (conf.match(/add_header Content-Security-Policy-Report-Only /g) || []).length;
  assert.ok(withSecurity >= 5, 'ожидалось не меньше пяти мест с Permissions-Policy, найдено ' + withSecurity);
  assert.equal(withCsp, withSecurity, 'в каждом месте с Permissions-Policy должен быть и CSP-заголовок');
});

test('политика пускает Google Identity Services и ничего лишнего', () => {
  assert.ok(directive('script-src').includes('https://accounts.google.com/gsi/client'));
  assert.ok(directive('frame-src').includes('https://accounts.google.com/gsi/'));
  assert.ok(directive('connect-src').includes('https://accounts.google.com/gsi/'));
  assert.ok(directive('style-src').includes('https://accounts.google.com/gsi/style'));
  assert.deepEqual(directive('object-src'), ["'none'"]);
  assert.deepEqual(directive('default-src'), ["'self'"]);
});
