import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_GRAPH_NODES,
  parseGraphDepth,
  readGraph
} from '../src/pedigree.js';

const focus = '00000000-0000-4000-8000-000000000001';
const parent = '00000000-0000-4000-8000-000000000002';

test('graph depth is strict and bounded', () => {
  assert.equal(parseGraphDepth('1'), 1);
  assert.equal(parseGraphDepth('4'), 4);
  assert.equal(parseGraphDepth(undefined), 1);
  for (const value of ['', '0', '5', '1.5', '2junk', '1e2']) {
    assert.throws(() => parseGraphDepth(value), error => error.status === 400 && error.code === 'INVALID_DEPTH');
  }
});

test('graph window uses person_closure and returns frontend DTOs', async () => {
  const calls = [];
  const db = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (calls.length === 1) {
        assert.match(sql, /person_closure/);
        return { rows: [{ id: focus }, { id: parent }] };
      }
      if (calls.length === 2) {
        return {
          rows: [{
            id: focus, number: '1', tree_id: 't1', living_status: 'deceased',
            privacy_status: 'public', sex: 'male', grandma_number: null,
            avatar_document_id: null, avatar_offset_x: 50, avatar_offset_y: 50,
            avatar_scale: 100, created_at: '2026-01-01T00:00:00Z',
            given_name: 'Focus', surname: 'Person', patronymic: null,
            maiden_name: null, birth_date: '1900', birth_date_precision: 'exact',
            birth_place: null, death_date: '1980', death_date_precision: 'exact',
            death_place: null, burial_place: null
          }]
        };
      }
      return {
        rows: [{
          id: 'r1', tree_id: 't1', from_person_id: parent,
          to_person_id: focus, relation_type: 'parent', marriage_date: null,
          marriage_place: null, status: null, created_at: '2026-01-01T00:00:00Z'
        }]
      };
    }
  };

  const graph = await readGraph(db, 't1', focus, 2, { isOwner: true });
  assert.equal(graph.focus, focus);
  assert.equal(graph.depth, 2);
  assert.equal(graph.people[0].tree_id, 't1');
  assert.equal(graph.people[0].number, '1');
  assert.equal(graph.relationships[0].from_person_id, parent);
  assert.equal(graph.people.length, 1);
});

test('graph window refuses too many nodes with 429', async () => {
  const ids = Array.from({ length: MAX_GRAPH_NODES + 1 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
  }));
  const db = { query: async () => ({ rows: ids }) };
  await assert.rejects(
    readGraph(db, 't1', focus, 4, { isOwner: true }),
    error => error.status === 429 && error.code === 'GRAPH_TOO_LARGE' && error.maxNodes === MAX_GRAPH_NODES
  );
});
