/**
 * GET /api/search
 *
 * Query params:
 *   q           – free-text (name, place, keyword)
 *   type        – all | vitals | census | trees | news | immigration | military
 *   firstName   – given name filter
 *   lastName    – surname filter
 *   birthYear   – exact birth year
 *   birthPlace  – birth place text
 *   deathYear   – exact death year
 *   deathPlace  – death place text
 *   fatherName  – exact or partial visible father's name
 *   motherName  – exact or partial visible mother's name
 *   spouseName  – exact or partial visible spouse's name
 *   immYear     – immigration year
 *   immPlace    – immigration place
 *   gender      – male | female | any
 *   yearFrom    – period start
 *   yearTo      – period end
 *   exact       – "true" → exact name match (no fuzzy)
 *   page        – page number (default 1)
 *   limit       – results per page (default 20, max 100)
 *   sort        – relevance | year_asc | year_desc | name_asc
 *
 * Response:
 *   { total, page, limit, pages, results: [...] }
 */

import { Router } from 'express';
import { z } from 'zod';
import { getDb } from './db.js';
import { PRIVACY_PRIVATE } from './privacy.js';
import { requireAdmin } from './admin.js';
import { heavy } from './heavyLimits.js';
import { refreshSearchIndexAndWait } from './searchRefresh.js';

const router = Router();

// ── Validation schema ─────────────────────────────────────────────────────────
export const searchSchema = z.object({
  q:          z.string().max(200).optional(),
  type:       z.enum(['all','vitals','census','trees','news','immigration','military']).optional().default('all'),
  firstName:  z.string().max(100).optional(),
  lastName:   z.string().max(100).optional(),
  birthYear:  z.coerce.number().int().min(1400).max(2100).optional(),
  birthPlace: z.string().max(200).optional(),
  deathYear:  z.coerce.number().int().min(1400).max(2100).optional(),
  deathPlace: z.string().max(200).optional(),
  fatherName: z.string().trim().max(100).optional(),
  motherName: z.string().trim().max(100).optional(),
  spouseName: z.string().trim().max(100).optional(),
  immYear:    z.coerce.number().int().min(1400).max(2100).optional(),
  immPlace:   z.string().max(200).optional(),
  gender:     z.enum(['male','female','any']).optional().default('any'),
  yearFrom:   z.coerce.number().int().min(1400).max(2100).optional(),
  yearTo:     z.coerce.number().int().min(1400).max(2100).optional(),
  exact:      z.enum(['true','false']).optional().default('false'),
  page:       z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit:      z.coerce.number().int().min(1).max(100).optional().default(20),
  sort:       z.enum(['relevance','year_asc','year_desc','name_asc']).optional().default('relevance'),
});

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Build a tsquery from a free-text string.
 * Splits by whitespace, escapes special chars, joins with <-> (phrase) or & (all words).
 */
function toTsQuery(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return words
    .map(w => w.replace(/[^a-zA-ZÀ-ÿа-яА-ЯёЁ0-9-]/g, '') + ':*')
    .filter(Boolean)
    .join(' & ');
}

/**
 * Escape a value for a LIKE/ILIKE pattern.
 */
function escapeLike(str) {
  return str.replace(/[%_\\]/g, c => `\\${c}`);
}

/**
 * Owners may find their own living, unknown, and private records.
 * Other users see only persons with an explicitly dated death and
 * privacy_status != private. Hidden relatives use the same rule.
 *
 * Условие проверяется по живой таблице persons, а не по полям индекса:
 * индекс — материализованное представление и может отставать от данных.
 *
 * @param {string} alias — псевдоним search_index в запросе
 * @param {number} userParam — номер параметра с id вошедшего
 */
export function personVisibleSql(alias, userParam) {
  return `exists (
    select 1 from persons p
     where p.id = ${alias}.person_id and p.deleted_at is null
       and (${alias}.owner_id = $${userParam}
            or (p.privacy_status <> '${PRIVACY_PRIVATE}'
                and exists (select 1 from events d
                             where d.person_id = p.id
                               and d.event_type = 'death'
                               and nullif(btrim(d.date_original), '') is not null))))`;
}

const RELATION_FILTERS = {
  fatherName: {
    relative: `((lower(r.relation_type) = 'parent'
                 and r.to_person_id = si.person_id and r.from_person_id = rel.id)
             or (lower(r.relation_type) = 'child'
                 and r.from_person_id = si.person_id and r.to_person_id = rel.id))`,
    sex: 'male',
  },
  motherName: {
    relative: `((lower(r.relation_type) = 'parent'
                 and r.to_person_id = si.person_id and r.from_person_id = rel.id)
             or (lower(r.relation_type) = 'child'
                 and r.from_person_id = si.person_id and r.to_person_id = rel.id))`,
    sex: 'female',
  },
  spouseName: {
    relative: `((lower(r.relation_type) = 'spouse'
                 and r.from_person_id = si.person_id and r.to_person_id = rel.id)
             or (lower(r.relation_type) = 'spouse'
                 and r.to_person_id = si.person_id and r.from_person_id = rel.id))`,
  },
};

export function relativeNamePredicate(field, nameParam, userParam, exact) {
  const filter = RELATION_FILTERS[field];
  if (!filter) throw new TypeError(`Unsupported relative search field: ${field}`);

  const nameCondition = exact
    ? `lower(concat_ws(' ', rn.given_name, rn.patronymic, rn.surname, rn.maiden_name)) = lower($${nameParam})`
    : `concat_ws(' ', rn.given_name, rn.patronymic, rn.surname, rn.maiden_name) ilike $${nameParam} escape '\\'`;

  return `exists (
    select 1
      from relationships r
      join persons rel on rel.id = case
        when r.from_person_id = si.person_id then r.to_person_id
        else r.from_person_id
      end
      join person_names rn on rn.person_id = rel.id and rn.is_primary = true
     where r.tree_id = si.tree_id
       and r.deleted_at is null
       and rel.tree_id = si.tree_id
       and rel.deleted_at is null
       and (${filter.relative})
       ${filter.sex ? `and rel.sex = '${filter.sex}'` : ''}
       and (si.owner_id = $${userParam}
            or (rel.privacy_status <> '${PRIVACY_PRIVATE}'
                and exists (select 1 from events rd
                             where rd.person_id = rel.id
                               and rd.event_type = 'death'
                               and nullif(btrim(rd.date_original), '') is not null)))
       and ${nameCondition}
  )`;
}

// ── Route handler ─────────────────────────────────────────────────────────────
router.get('/search', ...heavy.search, async (req, res, next) => {
  try {
    const params = searchSchema.parse(req.query);
    const db     = getDb();

    // ── «Генеалогические деревья» — ищем сами деревья (публичные + свои), а не людей в них.
    if (params.type === 'trees') {
      const args = [];
      const where = [];
      // Роутер смонтирован за requireUser, поэтому req.user здесь есть всегда:
      // гостевого доступа в проекте нет (решение владельца 13.09.2026).
      args.push(req.user.id);
      where.push(`(t.visibility = 'public' OR t.owner_id = $${args.length})`);
      if (params.q) { args.push(`%${escapeLike(params.q.trim())}%`); where.push(`(t.name ilike $${args.length} OR t.description ilike $${args.length})`); }
      const whereClause = where.length ? 'where ' + where.join(' and ') : '';
      const offset = (params.page - 1) * params.limit;
      const countSql = `select count(*)::int as total from trees t ${whereClause}`;
      const resultSql = `select t.id, t.name, t.description, t.created_at, u.name as owner_name
                          from trees t join users u on u.id = t.owner_id ${whereClause}
                          order by t.created_at desc limit ${params.limit} offset ${offset}`;
      const [countResult, rowsResult] = await Promise.all([db.query(countSql, args), db.query(resultSql, args)]);
      const total = countResult.rows[0]?.total ?? 0;
      return res.json({
        total, page: params.page, limit: params.limit, pages: Math.ceil(total / params.limit),
        results: rowsResult.rows.map(r => ({ ...r, resultType: 'tree' })),
      });
    }

    // ── «Газеты» — общий архивный каталог (archive_records), не привязан к дереву.
    // Пока пусто, пока никто не добавил ни одной газетной записи через каталог — это честно, не выдумываем данные.
    if (params.type === 'news') {
      const args = ['newspaper'];
      const where = ['record_type = $1'];
      if (params.q) { args.push(`%${escapeLike(params.q.trim())}%`); where.push(`(title ilike $${args.length} OR notes ilike $${args.length} OR settlement ilike $${args.length})`); }
      const whereClause = 'where ' + where.join(' and ');
      const offset = (params.page - 1) * params.limit;
      const countSql = `select count(*)::int as total from archive_records ${whereClause}`;
      const resultSql = `select id, title, settlement, region, year_from, year_to, repository, url, notes
                          from archive_records ${whereClause}
                          order by created_at desc limit ${params.limit} offset ${offset}`;
      const [countResult, rowsResult] = await Promise.all([db.query(countSql, args), db.query(resultSql, args)]);
      const total = countResult.rows[0]?.total ?? 0;
      return res.json({
        total, page: params.page, limit: params.limit, pages: Math.ceil(total / params.limit),
        results: rowsResult.rows.map(r => ({ ...r, resultType: 'archive' })),
      });
    }

    const args   = [];   // positional query parameters
    const where  = [];   // WHERE clauses

    // ── Видимость: публичные деревья плюс собственные.
    // Запрос без сессии сюда не доходит — роутер за requireUser.
    args.push(req.user.id);
    where.push(`(si.visibility = 'public' OR si.owner_id = $${args.length})`);
    where.push(personVisibleSql('si', args.length));

    // Relationship filters use only active links in the same tree. The related
    // person must independently pass the deceased/visibility rules to prevent
    // these filters from becoming an existence oracle for hidden relatives.
    for (const field of ['fatherName', 'motherName', 'spouseName']) {
      if (!params[field]) continue;
      args.push(params.exact === 'true'
        ? params[field]
        : `%${escapeLike(params[field])}%`
      );
      where.push(relativeNamePredicate(field, args.length, 1, params.exact === 'true'));
    }

    // ── Full-text search ──────────────────────────────────────────────────────
    let rankExpr = '1';
    if (params.q) {
      const tsq = toTsQuery(params.q);
      if (tsq) {
        args.push(tsq);
        const n = args.length;
        where.push(`si.search_vector @@ to_tsquery('simple', $${n})`);
        rankExpr = `ts_rank_cd(si.search_vector, to_tsquery('simple', $${n}))`;
      }
    }

    // ── Exact / partial name filters ─────────────────────────────────────────
    if (params.firstName) {
      args.push(params.exact === 'true'
        ? params.firstName.trim()
        : `%${escapeLike(params.firstName.trim())}%`
      );
      where.push(params.exact === 'true'
        ? `lower(si.given_name) = lower($${args.length})`
        : `si.given_name ilike $${args.length}`
      );
    }

    if (params.lastName) {
      args.push(params.exact === 'true'
        ? params.lastName.trim()
        : `%${escapeLike(params.lastName.trim())}%`
      );
      where.push(params.exact === 'true'
        ? `lower(si.surname) = lower($${args.length})`
        : `(si.surname ilike $${args.length} OR si.maiden_name ilike $${args.length})`
      );
    }

    // ── Year / place filters ──────────────────────────────────────────────────
    if (params.birthYear) {
      args.push(params.birthYear);
      where.push(`extract(year from si.birth_year)::int = $${args.length}`);
    }
    if (params.birthPlace) {
      args.push(`%${escapeLike(params.birthPlace.trim())}%`);
      where.push(`si.birth_place ilike $${args.length}`);
    }
    if (params.deathYear) {
      args.push(params.deathYear);
      where.push(`extract(year from si.death_year)::int = $${args.length}`);
    }
    if (params.deathPlace) {
      args.push(`%${escapeLike(params.deathPlace.trim())}%`);
      where.push(`si.death_place ilike $${args.length}`);
    }
    if (params.immYear) {
      args.push(params.immYear);
      where.push(`extract(year from si.imm_date::date)::int = $${args.length}`);
    }
    if (params.immPlace) {
      args.push(`%${escapeLike(params.immPlace.trim())}%`);
      where.push(`si.imm_place ilike $${args.length}`);
    }

    // ── Period range ──────────────────────────────────────────────────────────
    if (params.yearFrom) {
      args.push(`${params.yearFrom}-01-01`);
      where.push(`(si.birth_year >= $${args.length} OR si.death_year >= $${args.length})`);
    }
    if (params.yearTo) {
      args.push(`${params.yearTo}-12-31`);
      where.push(`(si.birth_year <= $${args.length} OR si.death_year <= $${args.length})`);
    }

    // ── Record type filter ────────────────────────────────────────────────────
    // For the MVP the "type" maps to which fields are populated.
    // In production this would join a separate record_type column.
    if (params.type !== 'all') {
      switch (params.type) {
        case 'vitals':
          where.push(`(si.birth_date is not null OR si.death_date is not null)`);
          break;
        case 'immigration':
          where.push(`si.imm_date is not null`);
          break;
        case 'census':
          // census records: persons from events of type 'census'
          where.push(`exists(
            select 1 from events ev
            where ev.person_id = si.person_id and ev.event_type = 'census'
          )`);
          break;
      }
    }

    // ── Sorting ───────────────────────────────────────────────────────────────
    const ORDER = {
      relevance:  `${rankExpr} desc, si.surname asc`,
      year_asc:   `si.birth_year asc nulls last`,
      year_desc:  `si.birth_year desc nulls last`,
      name_asc:   `si.surname asc, si.given_name asc`,
    };
    const orderSql = ORDER[params.sort] ?? ORDER.relevance;

    // ── Pagination ────────────────────────────────────────────────────────────
    const offset = (params.page - 1) * params.limit;
    args.push(params.limit);
    const limitArg = args.length;
    args.push(offset);
    const offsetArg = args.length;

    const whereClause = where.length ? `where ${where.join(' and ')}` : '';

    // ── Count query ───────────────────────────────────────────────────────────
    const countSql = `
      select count(*)::int as total
      from search_index si
      ${whereClause}
    `;

    // ── Results query ─────────────────────────────────────────────────────────
    const resultSql = `
      select
        si.person_id        as id,
        si.tree_id,
        si.given_name,
        si.surname,
        si.maiden_name,
        si.birth_date,
        to_char(si.birth_year, 'YYYY') as birth_year,
        si.birth_place,
        si.death_date,
        to_char(si.death_year, 'YYYY') as death_year,
        si.death_place,
        si.imm_date,
        si.imm_place,
        ${rankExpr}         as rank
      from search_index si
      ${whereClause}
      order by ${orderSql}
      limit $${limitArg}
      offset $${offsetArg}
    `;

    const [countResult, rowsResult] = await Promise.all([
      db.query(countSql,   args.slice(0, args.length - 2)),
      db.query(resultSql,  args),
    ]);

    const total = countResult.rows[0]?.total ?? 0;

    return res.json({
      total,
      page:    params.page,
      limit:   params.limit,
      pages:   Math.ceil(total / params.limit),
      results: rowsResult.rows.map(r => ({ ...r, resultType: 'person' })),
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'INVALID_PARAMS', details: error.flatten() });
    }
    next(error);
  }
});

// ── Refresh search index (admin only, or called after mutations) ──────────────
// Перестройка индекса — тяжёлая операция; до 02.10 её мог запустить любой
// вошедший (план работ, п. 1.1).
router.post('/search/refresh', requireAdmin, async (req, res, next) => {
  try {
    await refreshSearchIndexAndWait();
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// ── Реальные счётчики по категориям — вместо захардкоженных «8.4M» на фронтенде.
router.get('/search/counts', ...heavy.searchCounts, async (req, res, next) => {
  try {
    const db = getDb();
    // Как и выше: сессия здесь есть всегда, ветка «только публичное» убрана.
    const visArg = [req.user.id];
    const visWhere = `(si.visibility = 'public' OR si.owner_id = $1) and ${personVisibleSql('si', 1)}`;
    const treeVisWhere = `(t.visibility = 'public' OR t.owner_id = $1)`;

    const [all, vitals, census, immigration, trees, news] = await Promise.all([
      db.query(`select count(*)::int as c from search_index si where ${visWhere}`, visArg),
      db.query(`select count(*)::int as c from search_index si where ${visWhere} and (si.birth_date is not null or si.death_date is not null)`, visArg),
      db.query(`select count(*)::int as c from search_index si where ${visWhere} and exists(select 1 from events ev where ev.person_id = si.person_id and ev.event_type = 'census')`, visArg),
      db.query(`select count(*)::int as c from search_index si where ${visWhere} and si.imm_date is not null`, visArg),
      db.query(`select count(*)::int as c from trees t where ${treeVisWhere}`, visArg),
      db.query(`select count(*)::int as c from archive_records where record_type = 'newspaper'`),
    ]);

    res.json({
      counts: {
        all:         all.rows[0].c,
        vitals:      vitals.rows[0].c,
        census:      census.rows[0].c,
        trees:       trees.rows[0].c,
        news:        news.rows[0].c,
        immigration: immigration.rows[0].c,
        military:    0, // нет источника данных для военных записей — честный ноль, не выдумываем
      }
    });
  } catch (error) { next(error); }
});

export default router;
