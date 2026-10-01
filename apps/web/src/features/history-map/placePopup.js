// Сборка HTML попапа маркера на карте мест дерева.
//
// Leaflet принимает попап строкой HTML, поэтому всё, что пришло из данных
// дерева (название места, тип события, дата, имя), экранируется. Без этого
// название вида `<img src=x onerror=…>` выполняло скрипт у каждого, кто
// открыл карту (аудит 01.10.2026, п. 5). Модуль без Leaflet и React —
// проверяется тестом apps/web/tests/map-popup.test.mjs.

export const EVENT_TYPE_KEYS = { birth: 'ev-birth', death: 'ev-death', marriage: 'ev-marriage', baptism: 'ev-baptism', immigration: 'ev-immigration', residence: 'ev-residence', occupation: 'ev-occupation', military: 'ev-military', education: 'ev-education', other: 'ev-other' };

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
}

export function placePopupHtml(place, t) {
  const eventsHtml = place.events.map(ev =>
    '<div style="margin-bottom:4px"><strong>' + escapeHtml(EVENT_TYPE_KEYS[ev.eventType] ? t(EVENT_TYPE_KEYS[ev.eventType]) : ev.eventType) + '</strong>' +
    (ev.date ? ' · ' + escapeHtml(ev.date) : '') + '<br/><small>' + escapeHtml(ev.personName || '—') + '</small></div>'
  ).join('');
  return '<strong>' + escapeHtml(place.name) + '</strong><hr style="margin:6px 0"/>' + eventsHtml;
}
