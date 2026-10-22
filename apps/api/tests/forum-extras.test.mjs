import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

test('миграция 031: правка, поиск и жалобы форума только добавляют', () => {
  const sql = read('../data/migrations/031_forum_edit_search_reports.sql');
  assert.match(sql, /edited_at/);
  assert.match(sql, /pg_trgm/);
  assert.match(sql, /create table (if not exists )?forum_reports/i);
  // Жалоба переживает удаление цели и жалующегося: ссылки обнуляются, выдержка хранится в ней.
  const reports = sql.slice(sql.search(/create table (if not exists )?forum_reports/i), sql.indexOf('uq_forum_reports_reporter_topic'));
  assert.doesNotMatch(reports, /on delete cascade/i);
  assert.match(reports, /topic_id uuid references forum_topics\(id\) on delete set null/i);
  assert.match(reports, /post_id uuid references forum_posts\(id\) on delete set null/i);
  assert.match(reports, /reporter_id uuid references users\(id\) on delete set null/i);
  assert.match(reports, /target_excerpt/);
  assert.doesNotMatch(sql, /\b(drop|truncate|delete\s+from)\b/i);
});

test('API форума: правка только автором, жалобы и поиск ограничены', () => {
  const src = read('../src/community.js');
  assert.match(src, /router\.patch\('\/forum\/posts\/:postId'/);
  assert.match(src, /router\.patch\('\/forum\/topics\/:topicId'/);
  assert.match(src, /router\.get\('\/forum\/search', searchLimiter/);
  assert.match(src, /router\.post\('\/forum\/reports'/);
  assert.match(src, /CANNOT_REPORT_OWN/);
  assert.match(src, /ALREADY_REPORTED/);
  assert.match(src, /notifyTopicReply/);
});

test('жалобы читаются из БД, а не из файла в контейнере', () => {
  const src = read('../src/admin.js');
  assert.match(src, /forum_reports/);
  assert.doesNotMatch(src, /reportsFile/);
});

test('форум: подписи новых элементов есть на DE, EN и RU', () => {
  const source = read('../../web/src/i18n.jsx');
  const markers = ['\n  de: {', '\n  en: {', '\n  ru: {'];
  const starts = markers.map(marker => source.indexOf(marker));
  assert.ok(starts.every(index => index > 0));
  const keys = [
    'forum-fates-warning', 'forum-edit', 'forum-edited', 'forum-save', 'forum-report', 'forum-report-title',
    'forum-report-reason', 'forum-report-details', 'forum-report-send', 'forum-report-sent',
    'forum-report-ALREADY_REPORTED', 'forum-report-CANNOT_REPORT_OWN', 'forum-search-ph', 'forum-search-btn',
    'forum-search-short', 'forum-search-count', 'forum-search-none', 'forum-search-topic', 'forum-search-post',
    'forum-search-clear',
    ...['spam', 'abuse', 'living_person_data', 'off_topic', 'other'].map(id => 'forum-report-reason-' + id)
  ];
  starts.forEach((start, i) => {
    const block = source.slice(start, i + 1 < starts.length ? starts[i + 1] : source.length);
    for (const key of keys) assert.ok(block.includes(`'${key}':`), `${markers[i].trim()} нет ${key}`);
  });
});

test('nginx: robots.txt и noindex для закрытых путей', () => {
  const conf = read('../../web/nginx.conf');
  assert.match(conf, /location = \/robots\.txt/);
  for (const path of ['/app', '/tree', '/search', '/admin', '/api']) assert.ok(conf.includes('Disallow: ' + path));
  assert.ok((conf.match(/X-Robots-Tag "noindex, nofollow"/g) || []).length >= 2);
});

test('форум: плашка раздела 6 и действия подключены в интерфейсе', () => {
  const view = read('../../web/src/features/forum/ForumView.jsx');
  assert.match(view, /role="note"/);
  assert.match(view, /hasFatesRubric/);
  assert.match(view, /\/forum\/reports/);
  assert.match(view, /\/forum\/search\?q=/);
  assert.match(view, /method: 'PATCH'/);
});

test('форум: лимит ответов 10 в минуту и отказ от уведомлений по теме', () => {
  const sql = read('../data/migrations/032_forum_topic_mutes.sql');
  assert.match(sql, /create table (if not exists )?forum_topic_mutes/i);
  assert.match(sql, /primary key \(user_id, topic_id\)/i);
  assert.doesNotMatch(sql, /\b(drop|truncate|delete\s+from)\b/i);
  const src = read('../src/community.js');
  assert.match(src, /const postLimiter = rateLimit\(\{[^}]*limit: 10/);
  assert.match(src, /router\.post\('\/forum\/topics\/:topicId\/posts', postLimiter/);
  assert.match(src, /router\.put\('\/forum\/topics\/:topicId\/mute'/);
  assert.match(src, /router\.delete\('\/forum\/topics\/:topicId\/mute'/);
  assert.match(src, /not exists \(select 1 from forum_topic_mutes m where m\.topic_id = \$1 and m\.user_id = r\.user_id\)/);
  const view = read('../../web/src/features/forum/ForumView.jsx');
  assert.match(view, /\/mute'/);
  const i18n = read('../../web/src/i18n.jsx');
  for (const key of ['forum-mute', 'forum-unmute']) {
    assert.equal((i18n.match(new RegExp(`'${key}':`, 'g')) || []).length, 3, key);
  }
});
