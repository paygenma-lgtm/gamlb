import { test } from 'node:test';
import assert from 'node:assert/strict';

import { personVisibleSql, relativeNamePredicate, searchSchema } from '../src/search.js';

test('relative query params are trimmed and bounded', () => {
  assert.equal(searchSchema.parse({ fatherName: '  Anna  ' }).fatherName, 'Anna');
  for (const field of ['fatherName', 'motherName', 'spouseName']) {
    assert.throws(() => searchSchema.parse({ [field]: 'x'.repeat(101) }));
  }
});

test('search visibility requires a dated death even for the tree owner', () => {
  const sql = personVisibleSql('si', 1);
  assert.match(sql, /p\.deleted_at is null/);
  assert.match(sql, /d\.event_type = 'death'/);
  assert.match(sql, /nullif\(btrim\(d\.date_original\), ''\) is not null/);
  assert.match(sql, /si\.owner_id = \$1\s+or p\.privacy_status <> 'private'/);
  assert.doesNotMatch(sql, /living_status/);
});

test('relative filters use only supported fields and bound values', () => {
  for (const field of ['fatherName', 'motherName', 'spouseName']) {
    const sql = relativeNamePredicate(field, 4, 1, true);
    assert.match(sql, /r\.deleted_at is null/);
    assert.match(sql, /rel\.deleted_at is null/);
    assert.match(sql, /rel\.tree_id = si\.tree_id/);
    assert.match(sql, /rd\.event_type = 'death'/);
    assert.match(sql, /rd\.date_original/);
    assert.match(sql, /lower\(concat_ws/);
    assert.match(sql, /\$4/);
    assert.match(sql, /\$1/);
    assert.doesNotMatch(sql, /fatherName|motherName|spouseName/);
  }
  assert.throws(() => relativeNamePredicate('unknown', 2, 1, false), TypeError);
});

test('father and mother filters require known matching sex', () => {
  assert.match(relativeNamePredicate('fatherName', 2, 1, false), /rel\.sex = 'male'/);
  assert.match(relativeNamePredicate('motherName', 2, 1, false), /rel\.sex = 'female'/);
});

test('spouse filters are symmetric and exact=false uses escaped parameter pattern', () => {
  const sql = relativeNamePredicate('spouseName', 3, 1, false);
  assert.match(sql, /r\.from_person_id = si\.person_id and r\.to_person_id = rel\.id/);
  assert.match(sql, /r\.to_person_id = si\.person_id and r\.from_person_id = rel\.id/);
  assert.match(sql, /ilike \$3 escape/);
  assert.doesNotMatch(sql, /rel\.sex/);
});
