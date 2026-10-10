// Номер GRANDMA в форме правки карточки (решение владельца 10.10.2026):
// поле рядом с «Приватность», ввод «#1605340» или «1605340», в базу —
// только цифры. Проверяются схема формы, маппер и место поля в форме.
//
// Запуск: node --test apps/web-tree/tests/grandma-number.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { editPersonSchema } = await import('../src/features/edit-person/model/schema.ts');
const { toPerson } = await import('../src/entities/person/model/mappers.ts');

const base = {
  givenName: 'Gennadi', surname: 'Martens', patronymic: '', maidenName: '',
  birthDatePrecision: 'exact', birthDay: '', birthMonth: '', birthYear: '',
  deathDatePrecision: 'exact', deathDay: '', deathMonth: '', deathYear: '',
  burialPlace: '', sex: 'male', livingStatus: 'living', privacyStatus: 'tree_members',
  birthDate: '', birthPlace: '', deathDate: '', deathPlace: ''
};

test('«#1605340» и «1605340» дают одни цифры, пусто — пусто', () => {
  assert.equal(editPersonSchema.parse({ ...base, grandmaNumber: '#1605340' }).grandmaNumber, '1605340');
  assert.equal(editPersonSchema.parse({ ...base, grandmaNumber: ' 1605340 ' }).grandmaNumber, '1605340');
  assert.equal(editPersonSchema.parse({ ...base, grandmaNumber: '' }).grandmaNumber, '');
});

test('буквы и лишние знаки не проходят', () => {
  assert.equal(editPersonSchema.safeParse({ ...base, grandmaNumber: '160gx' }).success, false);
  assert.equal(editPersonSchema.safeParse({ ...base, grandmaNumber: '12345678901' }).success, false);
});

test('маппер переносит grandma_number в карточку', () => {
  const dto = {
    id: '1', number: '1', tree_id: 't', living_status: 'living', privacy_status: 'tree_members', sex: 'male',
    grandma_number: '1605340', avatar_document_id: null, avatar_offset_x: null, avatar_offset_y: null,
    avatar_scale: null, created_at: '2026-10-10', given_name: 'Gennadi', surname: 'Martens', maiden_name: null,
    birth_date: null, birth_date_precision: null, birth_place: null, death_date: null, death_place: null
  };
  assert.equal(toPerson(dto).grandmaNumber, '1605340');
  assert.equal(toPerson({ ...dto, grandma_number: null }).grandmaNumber, undefined);
});

test('поле «GRANDMA №» стоит сразу за «Приватность»', () => {
  const modal = readFileSync(new URL('../src/features/edit-person/ui/EditPersonModal.tsx', import.meta.url), 'utf8');
  const privacy = modal.indexOf('<Field label="Приватность">');
  const grandma = modal.indexOf('<Field label="GRANDMA №"');
  assert.notEqual(privacy, -1);
  assert.ok(grandma > privacy && grandma - privacy < 600, 'GRANDMA № не рядом с приватностью');
});
