// Исторический каталог мест «История меннонитов».
//
// Чтение — любой вошедший пользователь (роутер монтируется за requireUser).
// Создание, изменение и удаление — только администратор (requireAdmin
// навешивается на каждый пишущий маршрут отдельно).
//
// Каталог общий для платформы: tree_id здесь нет, к пользовательским деревьям
// он не привязан и таблицы деревьев не затрагивает.

import { Router } from 'express';
import { z } from 'zod';
import { getDb } from './db.js';
import { requireAdmin } from './admin.js';
import {
  placeSchema,
  nameSchema,
  confessionSchema,
  periodSchema,
  routeSchema,
  eventSchema,
  sourceSchema,
  periodLinkSchema,
  routeRoleAllowed
} from './history/domain.js';

const router = Router();

// Все словари значений и схемы приходят из единого доменного модуля.
// Локальных массивов значений здесь нет намеренно: их дублирование уже
// приводило к расхождению схемы и кода.

function orNull(value) {
  return value === undefined || value === '' ? null : value;
}

function handleError(error, res, next) {
  if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
  if (error && error.code === '23505') return res.status(409).json({ error: 'SLUG_ALREADY_EXISTS' });
  if (error && error.code === '23503') return res.status(409).json({ error: 'REFERENCED_ROW_MISSING_OR_IN_USE' });
  return next(error);
}

// --------------------------------------------------------------------------
// Чтение: доступно любому вошедшему пользователю
// --------------------------------------------------------------------------

router.get('/place-catalog/periods', async (req, res, next) => {
  try {
    const { scope } = req.query;
    const values = [];
    let where = '';
    if (scope) { values.push(scope); where = 'where scope = $1'; }
    const { rows } = await getDb().query(
      `select p.*,
              (select count(*)::int from historical_period_places pp where pp.period_id = p.id) as place_count,
              (select count(*)::int from historical_period_events pe where pe.period_id = p.id) as event_count,
              (select count(*)::int from historical_period_routes pr where pr.period_id = p.id) as route_count
       from historical_periods p ${where} order by p.sort_order, p.year_from`, values);
    res.json({ periods: rows });
  } catch (e) { next(e); }
});

router.get('/place-catalog/tree', async (req, res, next) => {
  try {
    const { section, period } = req.query;
    const conditions = [];
    const values = [];
    let i = 1;
    if (section) { conditions.push(`p.historical_section = $${i++}`); values.push(section); }
    if (period) {
      conditions.push(`exists (select 1 from historical_period_places pp
                               join historical_periods hp on hp.id = pp.period_id
                               where pp.place_id = p.id and hp.slug = $${i++})`);
      values.push(period);
    }
    const where = conditions.length ? 'where ' + conditions.join(' and ') : '';
    const { rows } = await getDb().query(
      `select p.id, p.parent_id, p.slug, p.place_type, p.historical_section, p.catalog_status,
              p.name_ru, p.name_de, p.name_en, p.year_from, p.year_to, p.confidence_level, p.sort_order
       from place_catalog p ${where} order by p.sort_order, p.name_ru`, values);
    res.json({ places: rows });
  } catch (e) { next(e); }
});

router.get('/place-catalog/places', async (req, res, next) => {
  try {
    const { section, period, type, status, historicalStatus, parentId, q, hasSource } = req.query;
    const conditions = [];
    const values = [];
    let i = 1;
    if (section) { conditions.push(`p.historical_section = $${i++}`); values.push(section); }
    if (type) { conditions.push(`p.place_type = $${i++}`); values.push(type); }
    if (status) { conditions.push(`p.catalog_status = $${i++}`); values.push(status); }
    if (historicalStatus) { conditions.push(`p.historical_status = $${i++}`); values.push(historicalStatus); }
    if (parentId) { conditions.push(`p.parent_id = $${i++}`); values.push(parentId); }
    if (period) {
      conditions.push(`exists (select 1 from historical_period_places pp
                               join historical_periods hp on hp.id = pp.period_id
                               where pp.place_id = p.id and hp.slug = $${i++})`);
      values.push(period);
    }
    if (hasSource === 'true') {
      conditions.push('exists (select 1 from place_catalog_citations c where c.place_id = p.id)');
    }
    if (q) {
      // Поиск идёт и по основным названиям, и по всем вариантам,
      // поэтому Amsterdam и Амстердам находят одну и ту же запись.
      conditions.push(`(p.name_ru ilike $${i} or p.name_de ilike $${i} or p.name_en ilike $${i}
                        or p.modern_name ilike $${i}
                        or exists (select 1 from place_catalog_names n
                                   where n.place_id = p.id and n.name ilike $${i}))`);
      values.push('%' + q + '%');
      i += 1;
    }
    const where = conditions.length ? 'where ' + conditions.join(' and ') : '';
    const { rows } = await getDb().query(
      `select p.*, parent.slug as parent_slug, parent.name_ru as parent_name_ru,
              (select count(*)::int from place_catalog_citations c where c.place_id = p.id) as source_count
       from place_catalog p
       left join place_catalog parent on parent.id = p.parent_id
       ${where}
       order by p.sort_order, p.name_ru
       limit 500`, values);
    res.json({ places: rows });
  } catch (e) { next(e); }
});

router.get('/place-catalog/places/:placeId', async (req, res, next) => {
  try {
    const db = getDb();
    const { placeId } = req.params;
    const place = (await db.query(
      `select p.*, parent.slug as parent_slug, parent.name_ru as parent_name_ru,
              parent.name_de as parent_name_de, parent.name_en as parent_name_en
       from place_catalog p
       left join place_catalog parent on parent.id = p.parent_id
       where p.id = $1`, [placeId])).rows[0];
    if (!place) return res.status(404).json({ error: 'PLACE_NOT_FOUND' });
    const [children, names, confessions, periods, sources, routes] = await Promise.all([
      db.query('select id, slug, place_type, name_ru, name_de, name_en, catalog_status from place_catalog where parent_id = $1 order by sort_order, name_ru', [placeId]),
      db.query('select * from place_catalog_names where place_id = $1 order by name_kind, lang, name', [placeId]),
      db.query('select * from place_catalog_confessions where place_id = $1 order by year_from nulls first, confession', [placeId]),
      db.query(`select hp.* from historical_periods hp
                join historical_period_places pp on pp.period_id = hp.id
                where pp.place_id = $1 order by hp.sort_order`, [placeId]),
      db.query(`select s.*, c.detail from place_catalog_sources s
                join place_catalog_citations c on c.source_id = s.id
                where c.place_id = $1 order by s.title`, [placeId]),
      db.query(`select r.id, r.slug, r.directionality, r.title_ru, r.title_de, r.title_en, rp.role
                from place_catalog_routes r
                join place_catalog_route_places rp on rp.route_id = r.id
                where rp.place_id = $1 order by r.sort_order`, [placeId])
    ]);
    res.json({
      place,
      children: children.rows,
      names: names.rows,
      confessions: confessions.rows,
      periods: periods.rows,
      sources: sources.rows,
      routes: routes.rows
    });
  } catch (e) { next(e); }
});

router.get('/place-catalog/events', async (req, res, next) => {
  try {
    const { period, placeId } = req.query;
    const conditions = [];
    const values = [];
    let i = 1;
    if (period) {
      conditions.push(`exists (select 1 from historical_period_events pe
                               join historical_periods hp on hp.id = pe.period_id
                               where pe.event_id = e.id and hp.slug = $${i++})`);
      values.push(period);
    }
    if (placeId) { conditions.push(`e.place_id = $${i++}`); values.push(placeId); }
    const where = conditions.length ? 'where ' + conditions.join(' and ') : '';
    const { rows } = await getDb().query(
      `select e.*, p.slug as place_slug, p.name_ru as place_name_ru,
              p.name_de as place_name_de, p.name_en as place_name_en,
              coalesce((select json_agg(json_build_object('id', s.id, 'title', s.title, 'url', s.url))
                        from place_catalog_citations c
                        join place_catalog_sources s on s.id = c.source_id
                        where c.event_id = e.id), '[]'::json) as sources
       from historical_events e
       left join place_catalog p on p.id = e.place_id
       ${where}
       order by e.sort_order, e.year_from`, values);
    res.json({ events: rows });
  } catch (e) { next(e); }
});

router.get('/place-catalog/routes', async (req, res, next) => {
  try {
    const { period } = req.query;
    const values = [];
    let where = '';
    if (period) {
      where = `where exists (select 1 from historical_period_routes pr
                             join historical_periods hp on hp.id = pr.period_id
                             where pr.route_id = r.id and hp.slug = $1)`;
      values.push(period);
    }
    const { rows } = await getDb().query(
      `select r.*,
              coalesce((select json_agg(t.route_type order by t.route_type)
                        from place_catalog_route_types t where t.route_id = r.id), '[]'::json) as types,
              coalesce((select json_agg(json_build_object(
                          'placeId', p.id, 'slug', p.slug, 'role', rp.role,
                          'nameRu', p.name_ru, 'nameDe', p.name_de, 'nameEn', p.name_en)
                          order by rp.sort_order)
                        from place_catalog_route_places rp
                        join place_catalog p on p.id = rp.place_id
                        where rp.route_id = r.id), '[]'::json) as places
       from place_catalog_routes r
       ${where}
       order by r.sort_order, r.year_from`, values);
    res.json({ routes: rows });
  } catch (e) { next(e); }
});

router.get('/place-catalog/sources', async (req, res, next) => {
  try {
    const { rows } = await getDb().query(
      `select s.*,
              (select count(*)::int from place_catalog_citations c where c.source_id = s.id) as citation_count
       from place_catalog_sources s order by s.title`);
    res.json({ sources: rows });
  } catch (e) { next(e); }
});

// --------------------------------------------------------------------------
// Запись: только администратор
// --------------------------------------------------------------------------

router.post('/place-catalog/places', requireAdmin, async (req, res, next) => {
  try {
    const d = placeSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into place_catalog
         (slug, parent_id, place_type, historical_section, catalog_status,
          name_ru, name_de, name_en, modern_name, modern_country,
          description_ru, description_de, description_en,
          year_from, year_to, date_precision, historical_status, latitude, longitude,
          confidence_level, sort_order, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
       returning *`,
      [d.slug, orNull(d.parentId), d.placeType, d.historicalSection, d.catalogStatus || 'active',
        d.nameRu, d.nameDe, d.nameEn, orNull(d.modernName), orNull(d.modernCountry),
        orNull(d.descriptionRu), orNull(d.descriptionDe), orNull(d.descriptionEn),
        orNull(d.yearFrom), orNull(d.yearTo), d.datePrecision || 'unknown', d.historicalStatus || 'unknown',
        orNull(d.latitude), orNull(d.longitude),
        d.confidenceLevel || 'secondary', d.sortOrder || 0, req.user.id]);
    res.status(201).json({ place: rows[0] });
  } catch (e) { handleError(e, res, next); }
});

router.patch('/place-catalog/places/:placeId', requireAdmin, async (req, res, next) => {
  try {
    const d = placeSchema.partial().parse(req.body);
    const fields = {
      slug: d.slug, parent_id: d.parentId, place_type: d.placeType,
      historical_section: d.historicalSection, catalog_status: d.catalogStatus,
      name_ru: d.nameRu, name_de: d.nameDe, name_en: d.nameEn,
      modern_name: d.modernName, modern_country: d.modernCountry,
      description_ru: d.descriptionRu, description_de: d.descriptionDe, description_en: d.descriptionEn,
      year_from: d.yearFrom, year_to: d.yearTo, date_precision: d.datePrecision,
      historical_status: d.historicalStatus, latitude: d.latitude, longitude: d.longitude,
      confidence_level: d.confidenceLevel, sort_order: d.sortOrder
    };
    const sets = [];
    const values = [req.params.placeId];
    let i = 2;
    for (const [column, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      sets.push(`${column} = $${i++}`);
      values.push(value === '' ? null : value);
    }
    if (sets.length === 0) return res.status(400).json({ error: 'NOTHING_TO_UPDATE' });
    sets.push('updated_at = now()');
    const { rows } = await getDb().query(
      `update place_catalog set ${sets.join(', ')} where id = $1 returning *`, values);
    if (rows.length === 0) return res.status(404).json({ error: 'PLACE_NOT_FOUND' });
    res.json({ place: rows[0] });
  } catch (e) { handleError(e, res, next); }
});

router.delete('/place-catalog/places/:placeId', requireAdmin, async (req, res, next) => {
  try {
    const children = await getDb().query('select 1 from place_catalog where parent_id = $1 limit 1', [req.params.placeId]);
    if (children.rows.length > 0) return res.status(409).json({ error: 'PLACE_HAS_CHILDREN' });
    const { rowCount } = await getDb().query('delete from place_catalog where id = $1', [req.params.placeId]);
    if (rowCount === 0) return res.status(404).json({ error: 'PLACE_NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { handleError(e, res, next); }
});

router.post('/place-catalog/places/:placeId/names', requireAdmin, async (req, res, next) => {
  try {
    const d = nameSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into place_catalog_names (place_id, lang, name, name_kind, year_from, year_to)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (place_id, lang, name, name_kind) do nothing
       returning *`,
      [req.params.placeId, d.lang, d.name, d.nameKind || 'variant', orNull(d.yearFrom), orNull(d.yearTo)]);
    if (rows.length === 0) return res.status(409).json({ error: 'NAME_ALREADY_EXISTS' });
    res.status(201).json({ name: rows[0] });
  } catch (e) { handleError(e, res, next); }
});

router.delete('/place-catalog/names/:nameId', requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await getDb().query('delete from place_catalog_names where id = $1', [req.params.nameId]);
    if (rowCount === 0) return res.status(404).json({ error: 'NAME_NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { handleError(e, res, next); }
});

router.post('/place-catalog/places/:placeId/confessions', requireAdmin, async (req, res, next) => {
  try {
    const d = confessionSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into place_catalog_confessions
         (place_id, confession, role, year_from, year_to, share_percent, head_count, note, confidence_level)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
      [req.params.placeId, d.confession, d.role || 'community', orNull(d.yearFrom), orNull(d.yearTo),
        orNull(d.sharePercent), orNull(d.headCount), orNull(d.note), d.confidenceLevel || 'secondary']);
    res.status(201).json({ confession: rows[0] });
  } catch (e) { handleError(e, res, next); }
});

router.delete('/place-catalog/confessions/:confessionId', requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await getDb().query('delete from place_catalog_confessions where id = $1', [req.params.confessionId]);
    if (rowCount === 0) return res.status(404).json({ error: 'CONFESSION_NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { handleError(e, res, next); }
});

router.put('/place-catalog/places/:placeId/periods', requireAdmin, async (req, res, next) => {
  try {
    const d = periodLinkSchema.parse(req.body);
    const db = getDb();
    await db.query('delete from historical_period_places where place_id = $1', [req.params.placeId]);
    for (const periodId of d.periodIds) {
      await db.query(
        `insert into historical_period_places (period_id, place_id) values ($1,$2)
         on conflict (period_id, place_id) do nothing`, [periodId, req.params.placeId]);
    }
    res.json({ ok: true, count: d.periodIds.length });
  } catch (e) { handleError(e, res, next); }
});

router.post('/place-catalog/periods', requireAdmin, async (req, res, next) => {
  try {
    const d = periodSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into historical_periods
         (slug, sort_order, scope, year_from, year_to, date_precision, historical_status,
          title_ru, title_de, title_en, subtitle_ru, subtitle_de, subtitle_en,
          summary_ru, summary_de, summary_en, confidence_level)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning *`,
      [d.slug, d.sortOrder || 0, d.scope, orNull(d.yearFrom), orNull(d.yearTo), d.datePrecision || 'unknown', d.historicalStatus || 'unknown',
        d.titleRu, d.titleDe, d.titleEn, orNull(d.subtitleRu), orNull(d.subtitleDe), orNull(d.subtitleEn),
        orNull(d.summaryRu), orNull(d.summaryDe), orNull(d.summaryEn), d.confidenceLevel || 'secondary']);
    res.status(201).json({ period: rows[0] });
  } catch (e) { handleError(e, res, next); }
});

router.patch('/place-catalog/periods/:periodId', requireAdmin, async (req, res, next) => {
  try {
    const d = periodSchema.partial().parse(req.body);
    const fields = {
      slug: d.slug, sort_order: d.sortOrder, scope: d.scope,
      year_from: d.yearFrom, year_to: d.yearTo, date_precision: d.datePrecision,
      historical_status: d.historicalStatus, title_ru: d.titleRu, title_de: d.titleDe, title_en: d.titleEn,
      subtitle_ru: d.subtitleRu, subtitle_de: d.subtitleDe, subtitle_en: d.subtitleEn,
      summary_ru: d.summaryRu, summary_de: d.summaryDe, summary_en: d.summaryEn,
      confidence_level: d.confidenceLevel
    };
    const sets = [];
    const values = [req.params.periodId];
    let i = 2;
    for (const [column, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      sets.push(`${column} = $${i++}`);
      values.push(value === '' ? null : value);
    }
    if (sets.length === 0) return res.status(400).json({ error: 'NOTHING_TO_UPDATE' });
    sets.push('updated_at = now()');
    const { rows } = await getDb().query(
      `update historical_periods set ${sets.join(', ')} where id = $1 returning *`, values);
    if (rows.length === 0) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    res.json({ period: rows[0] });
  } catch (e) { handleError(e, res, next); }
});

router.delete('/place-catalog/periods/:periodId', requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await getDb().query('delete from historical_periods where id = $1', [req.params.periodId]);
    if (rowCount === 0) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { handleError(e, res, next); }
});

router.post('/place-catalog/routes', requireAdmin, async (req, res, next) => {
  try {
    const d = routeSchema.parse(req.body);
    if (d.places) {
      for (const item of d.places) {
        if (!routeRoleAllowed(d.directionality, item.role)) {
          return res.status(400).json({
            error: d.directionality === 'undirected'
              ? 'UNDIRECTED_ROUTE_REQUIRES_NODE_ROLE'
              : 'DIRECTED_ROUTE_FORBIDS_NODE_ROLE'
          });
        }
      }
    }
    const db = getDb();
    const { rows } = await db.query(
      `insert into place_catalog_routes
         (slug, directionality, title_ru, title_de, title_en,
          description_ru, description_de, description_en,
          year_from, year_to, date_precision, confidence_level, sort_order)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
      [d.slug, d.directionality, d.titleRu, d.titleDe, d.titleEn,
        orNull(d.descriptionRu), orNull(d.descriptionDe), orNull(d.descriptionEn),
        orNull(d.yearFrom), orNull(d.yearTo), d.datePrecision || 'about',
        d.confidenceLevel || 'secondary', d.sortOrder || 0]);
    const route = rows[0];
    for (const type of d.types || []) {
      await db.query(
        `insert into place_catalog_route_types (route_id, route_type) values ($1,$2)
         on conflict (route_id, route_type) do nothing`, [route.id, type]);
    }
    for (const item of d.places || []) {
      await db.query(
        `insert into place_catalog_route_places (route_id, place_id, role, sort_order)
         values ($1,$2,$3,$4)
         on conflict (route_id, place_id, role) do update set sort_order = excluded.sort_order`,
        [route.id, item.placeId, item.role, item.sortOrder || 0]);
    }
    res.status(201).json({ route });
  } catch (e) { handleError(e, res, next); }
});

router.delete('/place-catalog/routes/:routeId', requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await getDb().query('delete from place_catalog_routes where id = $1', [req.params.routeId]);
    if (rowCount === 0) return res.status(404).json({ error: 'ROUTE_NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { handleError(e, res, next); }
});

router.post('/place-catalog/events', requireAdmin, async (req, res, next) => {
  try {
    const d = eventSchema.parse(req.body);
    const db = getDb();
    const { rows } = await db.query(
      `insert into historical_events
         (slug, place_id, year_from, year_to, date_precision, historical_status,
          title_ru, title_de, title_en, description_ru, description_de, description_en,
          source_type, confidence_level, sort_order)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning *`,
      [d.slug, orNull(d.placeId), orNull(d.yearFrom), orNull(d.yearTo), d.datePrecision || 'unknown', d.historicalStatus || 'unknown',
        d.titleRu, d.titleDe, d.titleEn,
        orNull(d.descriptionRu), orNull(d.descriptionDe), orNull(d.descriptionEn),
        d.sourceType || 'secondary_literature', d.confidenceLevel || 'secondary', d.sortOrder || 0]);
    const event = rows[0];
    for (const periodId of d.periodIds || []) {
      await db.query(
        `insert into historical_period_events (period_id, event_id) values ($1,$2)
         on conflict (period_id, event_id) do nothing`, [periodId, event.id]);
    }
    res.status(201).json({ event });
  } catch (e) { handleError(e, res, next); }
});

router.delete('/place-catalog/events/:eventId', requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await getDb().query('delete from historical_events where id = $1', [req.params.eventId]);
    if (rowCount === 0) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { handleError(e, res, next); }
});

router.post('/place-catalog/sources', requireAdmin, async (req, res, next) => {
  try {
    const d = sourceSchema.parse(req.body);
    const { rows } = await getDb().query(
      `insert into place_catalog_sources
         (slug, title, author, publication, url, source_type, accessed_on, confidence_level, note)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
      [d.slug, d.title, orNull(d.author), orNull(d.publication), orNull(d.url),
        d.sourceType || 'web_reference', orNull(d.accessedOn), d.confidenceLevel || 'secondary', orNull(d.note)]);
    res.status(201).json({ source: rows[0] });
  } catch (e) { handleError(e, res, next); }
});

router.delete('/place-catalog/sources/:sourceId', requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await getDb().query('delete from place_catalog_sources where id = $1', [req.params.sourceId]);
    if (rowCount === 0) return res.status(404).json({ error: 'SOURCE_NOT_FOUND' });
    res.json({ ok: true });
  } catch (e) { handleError(e, res, next); }
});

export default router;
