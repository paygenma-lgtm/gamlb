// Попап маркера на карте мест дерева (HistoryMapView.jsx).
//
// До 02.10.2026 HTML попапа склеивался из строк без экранирования: название
// места, тип события, дата и имя человека попадали в разметку как есть.
// Название `<img src=x onerror=…>` выполняло скрипт у каждого, кто открыл
// карту дерева (аудит 01.10.2026, п. 5).
//
// Сборка попапа вынесена в placePopup.js — модуль без Leaflet, его можно
// проверить в node. Отдельно проверяется, что HistoryMapView.jsx пользуется
// им, а не собирает HTML сам.
//
// Запуск: node --test apps/web/tests/map-popup.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escapeHtml, placePopupHtml } from '../src/features/history-map/placePopup.js';

const EVIL = '<img src=x onerror=alert(1)>';
const t = (key) => ({ 'ev-birth': 'Рождение' })[key] || key;

test('escapeHtml экранирует служебные символы HTML', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(1906), '1906');
});

test('попап выводит теги из данных как текст', () => {
  const html = placePopupHtml({
    name: EVIL,
    events: [{ eventType: EVIL, date: EVIL, personName: EVIL }]
  }, t);
  assert.doesNotMatch(html, /<img/);
  assert.equal(html.split('&lt;img src=x onerror=alert(1)&gt;').length - 1, 4);
});

test('попап выглядит как раньше: место, перевод типа, дата, имя', () => {
  const html = placePopupHtml({
    name: 'Гнаденфельд',
    events: [
      { eventType: 'birth', date: '1906', personName: 'Иоганн Мартенс' },
      { eventType: 'other', date: null, personName: null }
    ]
  }, t);
  assert.equal(html,
    '<strong>Гнаденфельд</strong><hr style="margin:6px 0"/>' +
    '<div style="margin-bottom:4px"><strong>Рождение</strong> · 1906<br/><small>Иоганн Мартенс</small></div>' +
    '<div style="margin-bottom:4px"><strong>ev-other</strong><br/><small>—</small></div>');
});

test('HistoryMapView.jsx собирает попап через placePopupHtml', () => {
  const source = readFileSync(new URL('../src/features/history-map/HistoryMapView.jsx', import.meta.url), 'utf8');
  assert.match(source, /import \{[^}]*\bplacePopupHtml\b[^}]*\} from '\.\/placePopup\.js';/);
  assert.match(source, /bindPopup\(placePopupHtml\(place, t\)\)/);
  assert.doesNotMatch(source, /'<strong>' \+ place\.name/);
});
