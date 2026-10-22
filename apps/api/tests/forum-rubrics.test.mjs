import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FORUM_RUBRIC_GROUPS, FORUM_RUBRIC_IDS, MAX_RUBRICS_PER_TOPIC, isForumRubric, forumRubricKey
} from '../src/forumSections.js';

const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

test('рубрикатор: 7 групп и 27 уникальных листьев', () => {
  assert.equal(FORUM_RUBRIC_GROUPS.length, 7);
  assert.deepEqual(FORUM_RUBRIC_GROUPS.map(g => g.leaves.length), [3, 4, 6, 3, 5, 3, 3]);
  assert.equal(FORUM_RUBRIC_IDS.length, 27);
  assert.equal(new Set(FORUM_RUBRIC_IDS).size, 27);
  const groupIds = FORUM_RUBRIC_GROUPS.map(g => g.id);
  assert.ok(groupIds.every(id => !isForumRubric(id)), 'группа не бывает рубрикой');
  assert.ok(MAX_RUBRICS_PER_TOPIC >= 1);
});

test('рубрикатор: копии forumSections.js в api и web совпадают, кроме строки-ссылки', () => {
  const strip = text => text.split(/\r?\n/).filter(line => !line.includes('Точная копия этого файла')).join('\n');
  assert.equal(strip(read('../src/forumSections.js')), strip(read('../../web/src/forumSections.js')));
});

test('рубрикатор: у всех 34 узлов есть подписи DE, EN и RU', () => {
  const source = read('../../web/src/i18n.jsx');
  const langs = ['  de: {', '  en: {', '  ru: {'];
  const starts = langs.map(marker => source.indexOf('\n' + marker));
  assert.ok(starts.every(index => index > 0));
  const ids = [...FORUM_RUBRIC_GROUPS.map(g => g.id), ...FORUM_RUBRIC_IDS];
  starts.forEach((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : source.length;
    const block = source.slice(start, end);
    for (const id of ids) assert.ok(block.includes(`'${forumRubricKey(id)}':`), `${langs[i].trim()} нет ${id}`);
    for (const key of ['forum-rub-nav', 'forum-rub-none', 'forum-rub-reset', 'forum-rub-pick', 'forum-rub-required']) {
      assert.ok(block.includes(`'${key}':`), `${langs[i].trim()} нет ${key}`);
    }
  });
});

test('миграция 030 только добавляет и не трогает существующие темы', () => {
  const sql = read('../data/migrations/030_forum_rubrics.sql').toLowerCase();
  assert.match(sql, /create table if not exists forum_topic_rubrics/);
  assert.doesNotMatch(sql, /\b(drop|truncate)\b|delete from|\bupdate\b|alter table/);
  assert.doesNotMatch(sql, /insert into/);
});

test('API: рубрики обязательны, пишутся в транзакции, фильтр «И» через exists', () => {
  const src = read('../src/community.js');
  assert.match(src, /rubricIds: z\.array\(z\.enum\(FORUM_RUBRIC_IDS\)\)\.min\(1\)/);
  assert.match(src, /withTransaction\(async client =>[\s\S]*insert into forum_topic_rubrics/);
  assert.match(src, /for \(const rubric of rubrics\)[\s\S]*exists \(select 1 from forum_topic_rubrics/);
  assert.match(src, /no_rubric/);
  assert.match(src, /UNKNOWN_RUBRIC/);
});
