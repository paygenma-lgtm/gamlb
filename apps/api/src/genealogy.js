import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDb, withTransaction } from './db.js';
import { grantTreeAccess } from './treeAccessPublic.js';
import { sendMessage } from './messagesPublic.js';
import { checkDnaDocument, generalDocumentSql } from './dnaOwner.js';
import { readEncryptedFile } from './dnaVault.js';
import { geocodeAndUpsertPlace, GEOCODE_REQUEST_BUDGET_MS } from './geocode.js';
import { sendMail } from './mailer.js';
import { recordChange, safeSnapshot } from './changeLog.js';
import { recordGedcomImport } from './adminSettings.js';
import {
  projectRelationship,
  unprojectRelationship,
  syncMarriageEvent,
  importGedcomFamily
} from './familyProjection.js';
import { readAncestry, readDescendancy, readGraph, clampGenerations, parseGraphDepth } from './pedigree.js';
import { readPeopleList, readRelatives, buildPageLinks, clampCount, clampOffset } from './peopleList.js';
import { parseFields, isLiving, notLivingSql, visibilityCondition } from './privacy.js';
import { makeThumbnail } from './utils/thumbnail.js';
import { assertPersonsInTree } from './treeScope.js';
import { parseGedcom, exportGedcom } from './gedcom.js';
import { loadGedcomData } from './gedcomData.js';
import { parseDate } from './dateParse.js';
import { markOcrFailed } from './ocrStatus.js';
import { deleteTreeWithFiles } from './treeDelete.js';
import { relationshipInputError, isDuplicateRelationshipError, isRelationshipCycleError } from './relationshipGuard.js';
import { lockTreeGraph } from './treeLock.js';
import { heavy } from './heavyLimits.js';
import { assertPlanLimit } from './planLimits.js';
import { detectFileType, sha256File } from './documentsPublic.js';
import { createKeyedQueue } from './keyedQueue.js';

const router = Router();
const personGeocodeQueue = createKeyedQueue();
router.param('documentId', async (req, res, next, id) => {
  try {
    const action = (req.method === 'GET' || req.method === 'HEAD') && req.path.endsWith('/file') ? 'file' : 'generic';
    req.dnaDocumentAccess = await checkDnaDocument(getDb(), id, req.user.id, action);
    next();
  } catch (error) { next(error); }
});
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads');
const OCR_CACHE_DIR = path.join(os.tmpdir(), 'gamlb-tesseract');
await fs.mkdir(uploadDir, { recursive: true });
// Тип документа определяется по содержимому после загрузки (documentType.js), а не по
// mimetype от браузера: он бывает пустым, `application/octet-stream` или по чужому расширению.
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 25 * 1024 * 1024 }
});
const gedcomUpload = multer({ dest: uploadDir, limits: { fileSize: 25 * 1024 * 1024 } });
const personSchema = z.object({
  givenName: z.string().trim().min(1).max(100),
  surname: z.string().trim().max(100).optional().default(''),
  patronymic: z.string().trim().max(100).optional(),
  birthDate: z.string().max(40).optional(),
  // Точность даты, как в форме MyHeritage (этап Б, 03.10): точно, около, до,
  // после. Хранится в events.date_precision, колонка уже есть.
  birthDatePrecision: z.enum(['exact', 'approx', 'before', 'after']).optional(),
  birthPlace: z.string().max(200).optional(),
  deathDate: z.string().max(40).optional(),
  deathDatePrecision: z.enum(['exact', 'approx', 'before', 'after']).optional(),
  deathPlace: z.string().max(200).optional(),
  maidenName: z.string().trim().max(100).optional(),
  // Место захоронения — событие 'burial' (description + place_id), без
  // новых колонок.
  burialPlace: z.string().max(200).optional(),
  sex: z.enum(['male', 'female']).nullable().optional(),
  livingStatus: z.enum(['living', 'deceased', 'unknown']).optional(),
  privacyStatus: z.enum(['private', 'tree_members', 'public']).optional(),
  // Номер в GRANDMA (миграция 019): только цифры, «#» снимается; пустая
  // строка очищает поле.
  grandmaNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/^#/, ''))
    .refine((v) => v === '' || /^[0-9]{1,10}$/.test(v), 'GRANDMA: только цифры, до 10')
    .optional()
});
const relationSchema = z.object({
  fromPersonId: z.string().uuid(),
  toPersonId: z.string().uuid(),
  relationType: z.enum(['parent', 'spouse', 'child', 'sibling'])
});
const relationshipUpdateSchema = z.object({
  marriageDate: z.string().max(60).optional(),
  marriagePlace: z.string().max(200).optional(),
  status: z.enum(['married', 'divorced', 'widowed']).nullable().optional()
});
const treeSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional()
});
function treeId(req) {
  return req.params.treeId;
}
async function assertTree(ownerId, id) {
  const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, ownerId]);
  if (!rows[0]) {
    const e = new Error('TREE_NOT_FOUND');
    e.status = 404;
    throw e;
  }
  return rows[0];
}
// Для чтения (только GET людей/связей) — пускает и владельца, и того, кому выдан просмотр через tree_access.
// Ни один write-маршрут эту функцию не использует — там везде осталась строгая assertTree.
async function assertTreeRead(userId, id) {
  const { rows } = await getDb().query(
    `select t.*, (t.owner_id = $2) as is_owner
     from trees t
     left join tree_access a on a.tree_id = t.id and a.user_id = $2
     where t.id = $1 and (t.owner_id = $2 or a.user_id is not null)`,
    [id, userId]
  );
  if (!rows[0]) {
    const e = new Error('TREE_NOT_FOUND');
    e.status = 404;
    throw e;
  }
  return rows[0];
}

router.get('/trees', async (req, res, next) => {
  try {
    // Число людей и последнее обновление — для таблицы «Управление семейными
    // деревьями» в кабинете (пакет 6, 09.10). Отдельной отметки «изменено» в
    // базе нет: берётся самое позднее из журнала действий, добавления людей и
    // связей, а для пустого дерева — дата создания.
    const { rows } = await getDb().query(
      `with listed as (
         select t.*, 'owner' as role from trees t where t.owner_id=$1
         union all
         select t.*, 'viewer' as role from trees t join tree_access a on a.tree_id=t.id where a.user_id=$1
       )
       select l.*,
              (select count(*) from persons p where p.tree_id=l.id and p.deleted_at is null)::int as people_count,
              greatest(
                l.created_at,
                (select max(created_at) from persons where tree_id=l.id),
                (select max(created_at) from relationships where tree_id=l.id)
              ) as last_update
         from listed l
        order by l.created_at desc`,
      [req.user.id]
    );
    // Настройки приёма запросов (миграция 034) видит только владелец дерева, участнику они не нужны.
    res.json({
      trees: rows.map((row) => {
        if (row.role === 'owner') return row;
        const { allow_join_requests, notify_join_requests, ...rest } = row;
        return rest;
      })
    });
  } catch (e) {
    next(e);
  }
});
router.post('/trees', async (req, res, next) => {
  try {
    const data = treeSchema.parse(req.body);
    const { rows } = await withTransaction(async (c) => {
      await assertPlanLimit(c, req.user.id, 'trees');
      return c.query(
        'insert into trees(owner_id,name,description) values($1,$2,$3) returning *',
        [req.user.id, data.name, data.description || null]
      );
    });
    res.status(201).json({ tree: rows[0] });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});
router.delete('/trees/:treeId', async (req, res, next) => {
  try {
    // Запись дерева и файлы его документов и ДНК-кэшей стираются вместе (порядок — в treeDelete.js).
    const deleted = await deleteTreeWithFiles(withTransaction, {
      treeId: treeId(req),
      ownerId: req.user.id,
      uploadDir
    });
    if (!deleted) return res.status(404).json({ error: 'TREE_NOT_FOUND' });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});
router.patch('/trees/:treeId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const data = treeSchema
      .partial()
      .extend({
        visibility: z.enum(['private', 'tree_members', 'public']).optional(),
        rootPersonId: z.string().uuid().nullable().optional()
      })
      .parse(req.body);
    if (data.rootPersonId) {
      const own = (
        await getDb().query('select id from persons where id=$1 and tree_id=$2 and deleted_at is null', [
          data.rootPersonId,
          treeId(req)
        ])
      ).rows[0];
      if (!own) return res.status(400).json({ error: 'PERSON_NOT_IN_TREE' });
    }
    const { rows } = await getDb().query(
      'update trees set name=coalesce($1,name),description=coalesce($2,description),visibility=coalesce($3,visibility),root_person_id=case when $6::boolean then $4::uuid else root_person_id end where id=$5 and owner_id=$7 returning *',
      [
        data.name,
        data.description,
        data.visibility,
        data.rootPersonId || null,
        treeId(req),
        data.rootPersonId !== undefined,
        req.user.id
      ]
    );
    res.json({ tree: rows[0] });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});

// «Общие сведения» выбранного дерева для кабинета (макет «Управление
// семейными деревьями», одобрен 02.10; пакет 6, 09.10). Только чтение и
// только владельцу: участнику с доступом на просмотр — 404, как чужому.
// Удалённые люди и их события не считаются.
router.get('/trees/:treeId/summary', async (req, res, next) => {
  try {
    const owned = (
      await getDb().query('select id, created_at from trees where id=$1 and owner_id=$2', [treeId(req), req.user.id])
    ).rows[0];
    if (!owned) return res.status(404).json({ error: 'TREE_NOT_FOUND' });
    const { rows } = await getDb().query(
      `with alive as (select id from persons where tree_id=$1 and deleted_at is null),
            ev as (
              select e.* from events e
               where e.tree_id=$1
                 and ((e.person_id is not null and e.person_id in (select id from alive))
                   or (e.person_id is null and e.family_id is not null and exists (
                         select 1 from family_members fm
                          where fm.family_id=e.family_id and fm.role='partner' and fm.person_id in (select id from alive))))
            )
       select
         (select count(*) from alive)::int as people,
         (select count(*) from families f where f.tree_id=$1 and exists (
            select 1 from family_members fm where fm.family_id=f.id and fm.role='partner' and fm.person_id in (select id from alive)))::int as families,
         (select count(distinct lower(n.surname)) from person_names n
           where n.is_primary and n.person_id in (select id from alive) and coalesce(trim(n.surname),'')<>'')::int as surnames,
         (select count(*) from ev)::int as events,
         (select count(*) from sources where tree_id=$1)::int as sources,
         greatest(
           (select created_at from trees where id=$1),
           (select max(created_at) from persons where tree_id=$1),
           (select max(created_at) from relationships where tree_id=$1)
         ) as last_update`,
      [treeId(req)]
    );
    const edge = async (direction) =>
      (
        await getDb().query(
          `select e.event_type as type, e.date_original as date, e.person_id, n.given_name, n.surname
             from events e
             join persons p on p.id=e.person_id and p.deleted_at is null
             left join person_names n on n.person_id=p.id and n.is_primary
            where e.tree_id=$1 and e.date_from is not null
            order by e.date_from ${direction === 'first' ? 'asc' : 'desc'}, e.id
            limit 1`,
          [treeId(req)]
        )
      ).rows[0] || null;
    res.json({ summary: { ...rows[0], first_event: await edge('first'), last_event: await edge('last') } });
  } catch (e) {
    next(e);
  }
});

// Доступ на просмотр (выдаёт только владелец, только зарегистрированному на сайте пользователю по email).
router.get('/trees/:treeId/access', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      `select a.user_id, u.email, u.name, a.created_at
       from tree_access a join users u on u.id = a.user_id
       where a.tree_id = $1 order by a.created_at`,
      [treeId(req)]
    );
    res.json({ access: rows });
  } catch (e) {
    next(e);
  }
});
router.post('/trees/:treeId/access', async (req, res, next) => {
  try {
    const tree = await assertTree(req.user.id, treeId(req));
    const data = z.object({ email: z.string().trim().toLowerCase().email() }).parse(req.body);
    const { rows: userRows } = await getDb().query('select id,email,name from users where email=$1', [
      data.email
    ]);
    const target = userRows[0];
    if (!target) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'CANNOT_GRANT_SELF' });
    await grantTreeAccess(getDb(), { treeId: treeId(req), userId: target.id, grantedBy: req.user.id });
    await sendMessage(getDb(), {
      recipientId: target.id,
      senderId: req.user.id,
      title: 'Вам открыли доступ к дереву',
      body:
        (req.user.name || 'Пользователь GAMLB') +
        ' открыл(а) вам доступ на просмотр дерева «' +
        tree.name +
        '».'
    })
      .catch(() => {
        /* сообщение в ящике — не критично для самой выдачи доступа */
      });
    sendMail({
      to: target.email,
      subject: 'Вам открыли доступ к семейному древу на GAMLB',
      text:
        (req.user.name || 'Пользователь GAMLB') +
        ' открыл(а) вам доступ на просмотр дерева «' +
        tree.name +
        '». Зайдите на gamlb.org, чтобы посмотреть.'
    }).catch(() => {
      /* уведомление необязательно — доступ уже выдан, ошибка почты не должна ломать запрос */
    });
    res.status(201).json({ ok: true });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});
router.delete('/trees/:treeId/access/:userId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    await getDb().query('delete from tree_access where tree_id=$1 and user_id=$2', [
      treeId(req),
      req.params.userId
    ]);
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// Список персон древа. Приватность здесь такая же, как в новых маршрутах:
// персона со статусом private не выдаётся тому, кто не владеет древом, а у
// живых людей скрываются даты и места. Владелец видит своё полностью.
//
// Прежде маршрут отдавал всех подряд со всеми датами, и правила приватности
// в новых маршрутах обходились простым обращением сюда.
router.get('/trees/:treeId/people', async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    const isOwner = !!tree.is_owner;

    const { rows } = await getDb().query(
      `select p.id,p.number,p.tree_id,p.living_status,p.privacy_status,p.sex,p.grandma_number,
              p.avatar_document_id,p.avatar_offset_x,p.avatar_offset_y,p.avatar_scale,p.created_at,
              n.given_name,n.surname,n.patronymic,n.maiden_name,
              b.date_original as birth_date, b.date_precision as birth_date_precision,
              b.description as birth_place,
              d.date_original as death_date, d.date_precision as death_date_precision,
              d.description as death_place, bu.description as burial_place
         from persons p
         left join person_names n on n.person_id=p.id and n.is_primary=true
         left join lateral (
              select date_original, date_precision, description from events
               where person_id=p.id and event_type='birth' order by id limit 1
         ) b on true
         left join lateral (
              select date_original, date_precision, description from events
               where person_id=p.id and event_type='death' order by id limit 1
         ) d on true
         left join lateral (
              select description from events
               where person_id=p.id and event_type='burial' order by id limit 1
         ) bu on true
        where p.tree_id=$1 and p.deleted_at is null and ` +
        visibilityCondition('p', 2) +
        `
        order by n.surname,n.given_name`,
      [treeId(req), isOwner]
    );

    const people = rows.map((row) => {
      if (isOwner || !isLiving(row)) return row;
      // Живой для чужого — «<Private> Фамилия (девичья)» (решение владельца
      // 02.10, образец Ancestry): остаются фамилия, девичья фамилия и
      // признак «жив»; имя, отчество, пол, фото, даты и места не
      // показываются. Пометка privacyMasked говорит клиенту, что данные
      // скрыты намеренно, а не отсутствуют.
      return {
        id: row.id,
        number: row.number,
        tree_id: row.tree_id,
        living_status: row.living_status,
        privacy_status: row.privacy_status,
        created_at: row.created_at,
        surname: row.surname,
        maiden_name: row.maiden_name,
        privacyMasked: true
      };
    });

    res.json({ people });
  } catch (e) {
    next(e);
  }
});
// Заметки человека (вкладка «Заметки» боковой панели, миграция 020).
// Отдаются только заметки к человеку и к его событиям; служебные записи
// импорта (refn, chan и т. п.) наружу не идут. Приватность — как у списка
// людей: скрытого человека нет (404), у чужого живого заметок не видно.
router.get('/trees/:treeId/people/:personId/notes', async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    const isOwner = !!tree.is_owner;
    if (!z.string().uuid().safeParse(req.params.personId).success) {
      return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    }
    const person = (
      await getDb().query(
        `select p.id, p.living_status, d.date_original as death_date
           from persons p
           left join lateral (
                select date_original from events
                 where person_id=p.id and event_type='death' order by id limit 1
           ) d on true
          where p.id=$2 and p.tree_id=$1 and p.deleted_at is null and ` +
          visibilityCondition('p', 3),
        [treeId(req), req.params.personId, isOwner]
      )
    ).rows[0];
    if (!person) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    if (!isOwner && isLiving(person)) return res.json({ notes: [] });

    const { rows } = await getDb().query(
      `select n.id, n.kind, n.body, e.event_type
         from person_notes n
         left join events e on e.id = n.event_id
        where n.person_id=$1 and n.tree_id=$2 and n.kind in ('note','event_note')
        order by n.kind, n.created_at, n.id`,
      [person.id, treeId(req)]
    );
    res.json({
      notes: rows.map((row) => ({ id: row.id, kind: row.kind, body: row.body, eventType: row.event_type ?? null }))
    });
  } catch (e) {
    next(e);
  }
});
router.patch('/trees/:treeId/people/:personId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = personSchema.partial().parse(req.body);
    // Общий срок на все три места: после него новое место сохраняется только текстом (geocode.js).
    const deadlineAt = Date.now() + GEOCODE_REQUEST_BUDGET_MS;
    const birthPlace = d.birthPlace ? await geocodeAndUpsertPlace(d.birthPlace, { deadlineAt }) : null;
    const deathPlace = d.deathPlace ? await geocodeAndUpsertPlace(d.deathPlace, { deadlineAt }) : null;
    // Геокодер (очередь ограничителя и сеть) вызывается до транзакции: соединение пула не держится на внешнем сервисе.
    const burialPlace = d.burialPlace ? await geocodeAndUpsertPlace(d.burialPlace, { deadlineAt }) : null;
    // Снимки для журнала — вне транзакции и через safeSnapshot: сбой снимка не
    // должен прерывать транзакцию и отменять правку.
    const before = await safeSnapshot(getDb(), req.params.personId);
    await withTransaction(async (c) => {
      const owns = (
        await c.query('select id from persons where id=$1 and tree_id=$2 and deleted_at is null', [req.params.personId, treeId(req)])
      ).rows[0];
      if (!owns) {
        const e = new Error('PERSON_NOT_FOUND');
        e.status = 404;
        throw e;
      }
      if (d.givenName !== undefined || d.surname !== undefined || d.patronymic !== undefined) {
        await c.query(
          'update person_names set given_name=coalesce($1,given_name), surname=coalesce($2,surname), patronymic=coalesce($3,patronymic) where person_id=$4 and is_primary=true',
          [d.givenName, d.surname, d.patronymic, req.params.personId]
        );
      }
      // Девичья фамилия (этап Б, 03.10): переданная — как есть, пустая очищает.
      if (d.maidenName !== undefined) {
        await c.query('update person_names set maiden_name=$1 where person_id=$2 and is_primary=true', [
          d.maidenName || null,
          req.params.personId
        ]);
      }
      if (d.sex !== undefined) {
        await c.query('update persons set sex=$1 where id=$2', [d.sex, req.params.personId]);
      }
      if (d.livingStatus !== undefined) {
        await c.query('update persons set living_status=$1 where id=$2', [
          d.livingStatus,
          req.params.personId
        ]);
      }
      // Приватность из формы правки: до 03.10 поле проходило проверку, но не
      // записывалось — выбор владельца молча терялся.
      if (d.privacyStatus !== undefined) {
        await c.query('update persons set privacy_status=$1 where id=$2', [d.privacyStatus, req.params.personId]);
      }
      if (d.grandmaNumber !== undefined) {
        await c.query('update persons set grandma_number=$1 where id=$2', [
          d.grandmaNumber || null,
          req.params.personId
        ]);
      }
      if (d.birthDate !== undefined || d.birthPlace !== undefined || d.birthDatePrecision !== undefined) {
        const exists = (
          await c.query("select id from events where person_id=$1 and event_type='birth'", [
            req.params.personId
          ])
        ).rows[0];
        if (exists)
          await c.query(
            // Переданное поле записывается как есть, в том числе пустым: очищенная
            // в форме дата очищает и date_from, место — и place_id (до 03.10
            // coalesce оставлял в базе прежние значения). Не переданное — не
            // трогается.
            'update events set date_original=case when $1 then $2 else date_original end,date_from=case when $1 then $3::date else date_from end,description=case when $4 then $5 else description end,place_id=case when $4 then $6::uuid else place_id end,date_precision=coalesce($7,date_precision) where id=$8',
            [
              d.birthDate !== undefined,
              d.birthDate || null,
              d.birthDate ? parseDate(d.birthDate) : null,
              d.birthPlace !== undefined,
              d.birthPlace || null,
              birthPlace ? birthPlace.id : null,
              d.birthDatePrecision,
              exists.id
            ]
          );
        else
          await c.query(
            "insert into events(tree_id,person_id,event_type,date_original,date_from,description,place_id,date_precision) values($1,$2,'birth',$3,$4,$5,$6,$7)",
            [
              treeId(req),
              req.params.personId,
              d.birthDate || null,
              d.birthDate ? parseDate(d.birthDate) : null,
              d.birthPlace || null,
              birthPlace ? birthPlace.id : null,
              d.birthDatePrecision || 'exact'
            ]
          );
      }
      if (d.deathDate !== undefined || d.deathPlace !== undefined || d.deathDatePrecision !== undefined) {
        const exists = (
          await c.query("select id from events where person_id=$1 and event_type='death'", [
            req.params.personId
          ])
        ).rows[0];
        if (exists)
          await c.query(
            // Как у рождения: переданное — как есть, в том числе пустым.
            'update events set date_original=case when $1 then $2 else date_original end,date_from=case when $1 then $3::date else date_from end,description=case when $4 then $5 else description end,place_id=case when $4 then $6::uuid else place_id end,date_precision=coalesce($7,date_precision) where id=$8',
            [
              d.deathDate !== undefined,
              d.deathDate || null,
              d.deathDate ? parseDate(d.deathDate) : null,
              d.deathPlace !== undefined,
              d.deathPlace || null,
              deathPlace ? deathPlace.id : null,
              d.deathDatePrecision,
              exists.id
            ]
          );
        else
          await c.query(
            "insert into events(tree_id,person_id,event_type,date_original,date_from,description,place_id,date_precision) values($1,$2,'death',$3,$4,$5,$6,$7)",
            [
              treeId(req),
              req.params.personId,
              d.deathDate || null,
              d.deathDate ? parseDate(d.deathDate) : null,
              d.deathPlace || null,
              deathPlace ? deathPlace.id : null,
              d.deathDatePrecision || 'exact'
            ]
          );
      }
      // Место захоронения — событие 'burial' (этап Б, 03.10). Пустое значение
      // очищает место, само событие остаётся: данные не удаляются.
      if (d.burialPlace !== undefined) {
        const exists = (
          await c.query("select id from events where person_id=$1 and event_type='burial' order by id limit 1", [
            req.params.personId
          ])
        ).rows[0];
        if (exists)
          await c.query('update events set description=$1, place_id=$2 where id=$3', [
            d.burialPlace || null,
            burialPlace ? burialPlace.id : null,
            exists.id
          ]);
        else if (d.burialPlace)
          await c.query(
            "insert into events(tree_id,person_id,event_type,description,place_id) values($1,$2,'burial',$3,$4)",
            [treeId(req), req.params.personId, d.burialPlace, burialPlace ? burialPlace.id : null]
          );
      }
    });
    const after = await safeSnapshot(getDb(), req.params.personId);
    await recordChange({
      treeId: treeId(req),
      actorId: req.user.id,
      entityType: 'person',
      entityId: req.params.personId,
      action: 'update',
      before,
      after
    });
    res.json({ ok: true });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});
// Детали брака на связи: дата/место свадьбы, статус (женаты/разведены/вдовец).
router.patch('/trees/:treeId/relationships/:relationshipId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = relationshipUpdateSchema.parse(req.body);
    const relationship = await withTransaction(async (c) => {
      const { rows } = await c.query(
        // Переданное поле записывается как есть: пустая строка очищает дату и
        // место (10.10), статус null — снимает статус (этап Б, 03.10).
        // Непереданное поле не трогается.
        "update relationships set marriage_date=case when $1 then nullif($2,'') else marriage_date end,marriage_place=case when $3 then nullif($4,'') else marriage_place end,status=case when $5 then $6 else status end where id=$7 and tree_id=$8 and deleted_at is null returning *",
        [
          d.marriageDate !== undefined,
          d.marriageDate ?? null,
          d.marriagePlace !== undefined,
          d.marriagePlace ?? null,
          d.status !== undefined,
          d.status ?? null,
          req.params.relationshipId,
          treeId(req)
        ]
      );
      if (!rows[0]) return null;
      await syncMarriageEvent(c, rows[0]);
      return rows[0];
    });
    if (!relationship) return res.status(404).json({ error: 'RELATIONSHIP_NOT_FOUND' });
    res.json({ relationship });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});
// Аватар персоны: привязка к документу-фото + сохранённое кадрирование (панорама/зум).
// documentId: null явно снимает аватар; undefined (поле не передано) — не трогает текущую привязку.
const avatarSchema = z.object({
  documentId: z.string().uuid().nullable().optional(),
  offsetX: z.number().min(0).max(100).optional(),
  offsetY: z.number().min(0).max(100).optional(),
  scale: z.number().min(50).max(300).optional()
});
router.patch('/trees/:treeId/people/:personId/avatar', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = avatarSchema.parse(req.body);
    const owns = (
      await getDb().query('select id from persons where id=$1 and tree_id=$2 and deleted_at is null', [
        req.params.personId,
        treeId(req)
      ])
    ).rows[0];
    if (!owns) {
      const e = new Error('PERSON_NOT_FOUND');
      e.status = 404;
      throw e;
    }
    if (d.documentId) {
      await checkDnaDocument(getDb(), d.documentId, req.user.id, 'avatar');
      const doc = (
        await getDb().query('select id from documents where id=$1 and tree_id=$2', [
          d.documentId,
          treeId(req)
        ])
      ).rows[0];
      if (!doc) {
        const e = new Error('DOCUMENT_NOT_FOUND');
        e.status = 404;
        throw e;
      }
    }
    const sets = [];
    const vals = [];
    let i = 1;
    if (d.documentId !== undefined) {
      sets.push('avatar_document_id=$' + i++);
      vals.push(d.documentId);
    }
    if (d.offsetX !== undefined) {
      sets.push('avatar_offset_x=$' + i++);
      vals.push(d.offsetX);
    }
    if (d.offsetY !== undefined) {
      sets.push('avatar_offset_y=$' + i++);
      vals.push(d.offsetY);
    }
    if (d.scale !== undefined) {
      sets.push('avatar_scale=$' + i++);
      vals.push(d.scale);
    }
    if (sets.length) {
      vals.push(req.params.personId);
      await getDb().query('update persons set ' + sets.join(',') + ' where id=$' + i, vals);
    }
    const { rows } = await getDb().query(
      'select id,avatar_document_id,avatar_offset_x,avatar_offset_y,avatar_scale from persons where id=$1',
      [req.params.personId]
    );
    res.json({ person: rows[0] });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});
router.delete('/trees/:treeId/people/:personId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    // Мягкое удаление (миграция 017): строка persons остаётся, ставится
    // deleted_at. Связи персоны получают ту же метку — по ней задача 1.2
    // вернёт человека вместе с его связями одним действием. Проекция семей
    // (family_members) — производные данные, прежде их стирал каскад
    // внешнего ключа; здесь она снимается явно, как при удалении связи.
    const before = await safeSnapshot(getDb(), req.params.personId);
    const removed = await withTransaction(async (c) => {
      await lockTreeGraph(c, treeId(req));
      const { rows } = await c.query(
        'update persons set deleted_at=now() where id=$1 and tree_id=$2 and deleted_at is null returning id',
        [req.params.personId, treeId(req)]
      );
      if (!rows[0]) return null;
      const { rows: rels } = await c.query(
        `update relationships
            set deleted_at = (select deleted_at from persons where id=$1)
          where tree_id=$2 and (from_person_id=$1 or to_person_id=$1) and deleted_at is null
          returning *`,
        [req.params.personId, treeId(req)]
      );
      for (const r of rels) await unprojectRelationship(c, r);
      await c.query('delete from family_members where person_id=$1', [req.params.personId]);
      await c.query('update trees set root_person_id=null where id=$1 and root_person_id=$2', [
        treeId(req),
        req.params.personId
      ]);
      return rows[0];
    });
    if (!removed) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    await recordChange({
      treeId: treeId(req),
      actorId: req.user.id,
      entityType: 'person',
      entityId: req.params.personId,
      action: 'delete',
      before
    });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});
router.post('/trees/:treeId/people', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = personSchema.parse(req.body);
    // До транзакции, как в PATCH: соединение пула не держится на внешнем сервисе.
    // Поэтому место сохраняется в places и тогда, когда лимит тарифа отклонит добавление.
    // Очередь заменяет прежний порядок под блокировкой assertPlanLimit: добавления одного
    // пользователя ищут место по одному, и следующее находит уже сохранённое.
    // Срок считается до очереди, поэтому ожидание в ней входит в него. После срока уже сохранённое
    // место по-прежнему находится, а новое остаётся только текстом события, без строки в places.
    const deadlineAt = Date.now() + GEOCODE_REQUEST_BUDGET_MS;
    const [birthPlace, deathPlace] =
      d.birthPlace || d.deathPlace
        ? await personGeocodeQueue.run(req.user.id, async () => [
            d.birthPlace ? await geocodeAndUpsertPlace(d.birthPlace, { deadlineAt }) : null,
            d.deathPlace ? await geocodeAndUpsertPlace(d.deathPlace, { deadlineAt }) : null
          ])
        : [null, null];
    const person = await withTransaction(async (c) => {
      await assertPlanLimit(c, req.user.id, 'persons');
      const p = (
        await c.query(
          'insert into persons(tree_id,privacy_status,sex,living_status,grandma_number) values($1,$2,$3,$4,$5) returning *',
          [treeId(req), d.privacyStatus || 'tree_members', d.sex || null, d.livingStatus || 'unknown', d.grandmaNumber || null]
        )
      ).rows[0];
      await c.query('insert into person_names(person_id,given_name,surname,patronymic) values($1,$2,$3,$4)', [
        p.id,
        d.givenName,
        d.surname || '',
        d.patronymic || null
      ]);
      if (d.birthDate || d.birthPlace || d.birthDatePrecision)
        await c.query(
          "insert into events(tree_id,person_id,event_type,date_original,date_from,description,place_id,date_precision) values($1,$2,'birth',$3,$4,$5,$6,$7)",
          [
            treeId(req),
            p.id,
            d.birthDate || null,
            d.birthDate ? parseDate(d.birthDate) : null,
            d.birthPlace || null,
            birthPlace ? birthPlace.id : null,
            d.birthDatePrecision || 'exact'
          ]
        );
      if (d.deathDate || d.deathPlace)
        await c.query(
          "insert into events(tree_id,person_id,event_type,date_original,date_from,description,place_id) values($1,$2,'death',$3,$4,$5,$6)",
          [
            treeId(req),
            p.id,
            d.deathDate || null,
            d.deathDate ? parseDate(d.deathDate) : null,
            d.deathPlace || null,
            deathPlace ? deathPlace.id : null
          ]
        );
      return p;
    });
    await getDb().query('update trees set root_person_id=$1 where id=$2 and root_person_id is null', [
      person.id,
      treeId(req)
    ]);
    await recordChange({
      treeId: treeId(req),
      actorId: req.user.id,
      entityType: 'person',
      entityId: person.id,
      action: 'create',
      after: await safeSnapshot(getDb(), person.id)
    });
    res.status(201).json({ person });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});
// Догрузка одного поколения: родители либо дети вместе с супругами.
// Вызывается кликом по стрелке на крайней карточке, чтобы подтянуть
// следующий уровень без перезагрузки всего древа.
const relativesSchema = z.object({
  person: z.string().uuid(),
  direction: z.enum(['up', 'down']),
  fields: z.string().max(300).optional()
});
router.get('/trees/:treeId/relatives', async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    const q = relativesSchema.parse({
      person: req.query.person,
      direction: req.query.direction,
      fields: req.query.fields
    });
    const data = await readRelatives(
      getDb(),
      treeId(req),
      !!tree.is_owner,
      q.person,
      q.direction,
      parseFields(q.fields)
    );
    if (!data) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    res.set('Cache-Control', 'private, max-age=30');
    res.json(data);
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});

// Список персон древа: поиск, фильтры, постраничная выдача.
// Пространство q. — поиск, по умолчанию нечёткий; f. — строгие фильтры;
// count и offset без пространства имён.
const peopleListSchema = z.object({
  surname: z.string().max(120).optional(),
  givenName: z.string().max(120).optional(),
  surnameExact: z.boolean().optional(),
  givenNameExact: z.boolean().optional(),
  birthFrom: z.number().int().min(1).max(2999).nullable().optional(),
  birthTo: z.number().int().min(1).max(2999).nullable().optional(),
  sex: z.enum(['male', 'female']).optional(),
  livingStatus: z.enum(['living', 'deceased', 'unknown']).optional(),
  sort: z.enum(['surname', 'givenName', 'birth', 'created']).optional(),
  order: z.enum(['asc', 'desc']).optional()
});
router.get('/trees/:treeId/people-list', async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    const toYear = (v) => (v === undefined || v === '' ? undefined : Number(v));
    const parsed = peopleListSchema.parse({
      surname: req.query['q.surname'] || undefined,
      givenName: req.query['q.givenName'] || undefined,
      surnameExact: req.query['q.surname.exact'] === 'on' ? true : undefined,
      givenNameExact: req.query['q.givenName.exact'] === 'on' ? true : undefined,
      birthFrom: toYear(req.query['q.birthDate.from']),
      birthTo: toYear(req.query['q.birthDate.to']),
      sex: req.query['f.sex'] || undefined,
      livingStatus: req.query['f.livingStatus'] || undefined,
      sort: req.query.sort || undefined,
      order: req.query.order || undefined
    });
    const count = clampCount(req.query.count);
    const offset = clampOffset(req.query.offset);
    const query = Object.assign({}, parsed, {
      count: count,
      offset: offset,
      fields: parseFields(req.query.fields)
    });
    const data = await readPeopleList(getDb(), treeId(req), !!tree.is_owner, query);
    res.set('Cache-Control', 'private, max-age=30');
    res.json({
      people: data.people,
      total: data.total,
      count: count,
      offset: offset,
      links: buildPageLinks(req.baseUrl + req.path, req.query, count, offset, data.total)
    });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});

// Восходящая родословная: корень и его прямые предки. Боковые линии
// не входят. Потолок глубины — 9 поколений, задан в pedigree.js.
router.get('/trees/:treeId/ancestry', async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    const personId = String(req.query.person || '');
    if (!/^[0-9a-fA-F-]{36}$/.test(personId)) return res.status(400).json({ error: 'INVALID_PERSON' });
    const data = await readAncestry(getDb(), treeId(req), personId, req.query.generations, {
      spouses: req.query.spouse === 'true',
      personDetail: req.query.personDetail === 'true',
      isOwner: !!tree.is_owner,
      fields: parseFields(req.query.fields)
    });
    if (!data) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    res.set('Cache-Control', 'private, max-age=60');
    res.json(data);
  } catch (e) {
    next(e);
  }
});

// Нисходящая родословная. Супруги подключаются параметром spouses и
// получают суффикс -S к номеру партнёра.
router.get('/trees/:treeId/descendancy', async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    const personId = String(req.query.person || '');
    if (!/^[0-9a-fA-F-]{36}$/.test(personId)) return res.status(400).json({ error: 'INVALID_PERSON' });
    const data = await readDescendancy(getDb(), treeId(req), personId, req.query.generations, {
      spouses: req.query.spouses === 'true',
      personDetail: req.query.personDetail === 'true',
      isOwner: !!tree.is_owner,
      fields: parseFields(req.query.fields)
    });
    if (!data) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    res.set('Cache-Control', 'private, max-age=60');
    res.json(data);
  } catch (e) {
    next(e);
  }
});

router.get('/trees/:treeId/graph', ...heavy.graph, async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    let personId = String(req.query.focus || '');
    if (personId && !/^[0-9a-fA-F-]{36}$/.test(personId)) {
      return res.status(400).json({ error: 'INVALID_PERSON' });
    }
    if (!personId) {
      const { rows: rootRows } = await getDb().query(
        `select p.id
           from persons p
          where p.tree_id=$1 and p.deleted_at is null
            and ${visibilityCondition('p', 2)}
          order by p.created_at,p.id
          limit 1`,
        [treeId(req), !!tree.is_owner]
      );
      personId = rootRows[0]?.id || '';
    }
    if (!personId) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    const requested = parseGraphDepth(req.query.depth);
    const data = await readGraph(getDb(), treeId(req), personId, requested, {
      isOwner: !!tree.is_owner
    });
    if (!data) return res.status(404).json({ error: 'PERSON_NOT_FOUND' });
    res.set('Cache-Control', 'private, max-age=30');
    res.json(data);
  } catch (e) {
    if (e.code === 'INVALID_DEPTH') return res.status(400).json({ error: e.code, maxDepth: e.maxDepth });
    if (e.code === 'GRAPH_TOO_LARGE') return res.status(429).json({ error: e.code, maxNodes: e.maxNodes });
    next(e);
  }
});

// Связи. Если один из участников связи скрыт от этого пользователя, сама
// связь тоже не выдаётся: иначе по ней можно было бы восстановить факт
// существования скрытой персоны и её место в древе.
router.get('/trees/:treeId/relationships', async (req, res, next) => {
  try {
    const tree = await assertTreeRead(req.user.id, treeId(req));
    const countParam = req.query.count !== undefined;
    const offsetParam = req.query.offset !== undefined;
    const paginated = countParam || offsetParam;
    const count = paginated ? clampCount(req.query.count) : 0;
    const offset = paginated ? clampOffset(req.query.offset) : 0;
    const db = getDb();
    const baseWhere =
      `r.tree_id = $1
       and r.deleted_at is null and a.deleted_at is null and b.deleted_at is null
       and ` + visibilityCondition('a', 2) +
      `
       and ` + visibilityCondition('b', 2);
    let total = 0;
    if (paginated) {
      const totalResult = await db.query(
        `select count(*)::int as total
           from relationships r
           join persons a on a.id = r.from_person_id
           join persons b on b.id = r.to_person_id
          where ` + baseWhere,
        [treeId(req), !!tree.is_owner]
      );
      total = totalResult.rows[0]?.total || 0;
    }
    // Дата и место свадьбы, если в паре есть живой, — не для чужих (решение
    // владельца 02.10). Связь остаётся: линии дерева должны быть видны.
    const pageSql = paginated ? ' limit $3 offset $4' : '';
    const pageParams = paginated
      ? [treeId(req), !!tree.is_owner, count, offset]
      : [treeId(req), !!tree.is_owner];
    const { rows } = await db.query(
      `select r.*, (` + notLivingSql('a') + ` and ` + notLivingSql('b') + `) as both_not_living
         from relationships r
         join persons a on a.id = r.from_person_id
         join persons b on b.id = r.to_person_id
        where ` + baseWhere + `
        order by r.created_at` + pageSql,
      pageParams
    );
    const relationships = rows.map((row) => {
      const { both_not_living: bothNotLiving, ...relationship } = row;
      if (tree.is_owner || bothNotLiving) return relationship;
      return { ...relationship, marriage_date: null, marriage_place: null };
    });
    if (!paginated) return res.json({ relationships });
    res.json({
      relationships,
      total: total,
      count: count,
      offset: offset,
      links: buildPageLinks(req.baseUrl + req.path, req.query, count, offset, total)
    });
  } catch (e) {
    next(e);
  }
});
router.post('/trees/:treeId/relationships', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = relationSchema.parse(req.body);
    const inputError = relationshipInputError(d);
    if (inputError) return res.status(400).json({ error: inputError });
    await assertPersonsInTree(treeId(req), [d.fromPersonId, d.toPersonId]);
    const relationship = await withTransaction(async (c) => {
      await lockTreeGraph(c, treeId(req));
      const { rows } = await c.query(
        'insert into relationships(tree_id,from_person_id,to_person_id,relation_type) values($1,$2,$3,$4) returning *',
        [treeId(req), d.fromPersonId, d.toPersonId, d.relationType]
      );
      await projectRelationship(c, {
        treeId: treeId(req),
        fromPersonId: d.fromPersonId,
        toPersonId: d.toPersonId,
        relationType: d.relationType
      });
      return rows[0];
    });
    await recordChange({
      treeId: treeId(req),
      actorId: req.user.id,
      entityType: 'relationship',
      entityId: relationship.id,
      action: 'create',
      after: {
        fromPersonId: relationship.from_person_id,
        toPersonId: relationship.to_person_id,
        relationType: relationship.relation_type
      }
    });
    res.status(201).json({ relationship });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    if (isDuplicateRelationshipError(e)) return res.status(409).json({ error: 'RELATIONSHIP_EXISTS' });
    if (isRelationshipCycleError(e)) return res.status(409).json({ error: 'RELATIONSHIP_CYCLE' });
    next(e);
  }
});
router.delete('/trees/:treeId/relationships/:relationshipId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const removed = await withTransaction(async (c) => {
      await lockTreeGraph(c, treeId(req));
      const { rows } = await c.query('update relationships set deleted_at=now() where id=$1 and tree_id=$2 and deleted_at is null returning *', [
        req.params.relationshipId,
        treeId(req)
      ]);
      if (!rows[0]) return null;
      await unprojectRelationship(c, rows[0]);
      return rows[0];
    });
    if (!removed) return res.status(404).json({ error: 'RELATIONSHIP_NOT_FOUND' });
    await recordChange({
      treeId: treeId(req),
      actorId: req.user.id,
      entityType: 'relationship',
      entityId: req.params.relationshipId,
      action: 'delete',
      before: {
        fromPersonId: removed.from_person_id,
        toPersonId: removed.to_person_id,
        relationType: removed.relation_type
      }
    });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});
router.post('/trees/:treeId/import/gedcom', ...heavy.importGedcom, gedcomUpload.single('file'), async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    if (!req.file) return res.status(400).json({ error: 'FILE_REQUIRED' });
    const parsed = parseGedcom(await fs.readFile(req.file.path));
    const result = await withTransaction(async (c) => {
      await assertPlanLimit(c, req.user.id, 'persons', parsed.people.length);
      await lockTreeGraph(c, treeId(req));
      const ids = new Map();
      for (const p of parsed.people) {
        const [given, ...rest] = (p.name || 'Unknown').split('/');
        const name = given.trim();
        const surname = (rest[0] || '').trim();
        // Пол из файла (SEX M/F); прежде не читался, и у всех импортированных
        // он был пуст (решение владельца 09.10, пакет 5).
        const person = (
          await c.query('insert into persons(tree_id, sex) values($1,$2) returning id', [treeId(req), p.sex || null])
        ).rows[0];
        await c.query('insert into person_names(person_id,given_name,surname) values($1,$2,$3)', [
          person.id,
          name,
          surname
        ]);
        ids.set(p.gedcomId, person.id);
        // Даты и места рождения и смерти из файла. Прежде разбор их извлекал,
        // а импорт записывал только имена, и всё остальное терялось молча.
        for (const ev of p.events || []) {
          if (ev.type !== 'birth' && ev.type !== 'death') continue;
          if (!ev.date && !ev.place) continue;
          await c.query(
            'insert into events(tree_id,person_id,event_type,date_original,date_from,description) values($1,$2,$3,$4,$5,$6)',
            [
              treeId(req),
              person.id,
              ev.type,
              ev.date || null,
              ev.date ? parseDate(ev.date) : null,
              ev.place || null
            ]
          );
        }
      }
      let relations = 0;
      let familyCount = 0;
      for (const f of parsed.families) {
        const parentIds = [f.husband ? ids.get(f.husband) : null, f.wife ? ids.get(f.wife) : null].filter(
          Boolean
        );
        const childIds = f.children.map((ch) => ids.get(ch)).filter(Boolean);
        const familyId = await importGedcomFamily(c, treeId(req), parentIds, childIds);
        if (!familyId) continue;
        familyCount++;
        const marriage = (f.events || []).find((ev) => ev.type === 'marriage');
        if (marriage && (marriage.date || marriage.place)) {
          await c.query(
            "insert into events(tree_id,family_id,event_type,date_original,date_from,description) values($1,$2,'marriage',$3,$4,$5)",
            [
              treeId(req),
              familyId,
              marriage.date || null,
              marriage.date ? parseDate(marriage.date) : null,
              marriage.place || null
            ]
          );
        }
        if (parentIds.length === 2) {
          await c.query(
            'insert into relationships(tree_id,from_person_id,to_person_id,relation_type) values($1,$2,$3,$4) on conflict do nothing',
            [treeId(req), parentIds[0], parentIds[1], 'spouse']
          );
          relations++;
        }
        for (const childId of childIds) {
          for (const parentId of parentIds) {
            await c.query(
              'insert into relationships(tree_id,from_person_id,to_person_id,relation_type) values($1,$2,$3,$4) on conflict do nothing',
              [treeId(req), parentId, childId, 'parent']
            );
            relations++;
          }
        }
      }
      return { people: ids.size, families: familyCount, relationships: relations };
    });
    await fs.rm(req.file.path, { force: true });
    await getDb().query(
      'update trees set root_person_id=(select id from persons where tree_id=$1 and deleted_at is null order by created_at limit 1) where id=$1 and root_person_id is null',
      [treeId(req)]
    );
    // Учёт для раздела «БД» панели администратора: что, объём, кто, когда (миграция 026).
    await recordGedcomImport({ treeId: treeId(req), userId: req.user.id, fileName: req.file.originalname, sizeBytes: req.file.size, ...result });
    res.status(201).json({ imported: result });
  } catch (e) {
    if (req.file) await fs.rm(req.file.path, { force: true }).catch(() => {});
    if (isRelationshipCycleError(e)) return res.status(409).json({ error: 'RELATIONSHIP_CYCLE' });
    next(e);
  }
});
router.get('/trees/:treeId/export/gedcom', ...heavy.exportGedcom, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { people, families } = await loadGedcomData(getDb(), treeId(req));
    res.type('text/plain').attachment('gamlb-tree.ged').send(exportGedcom({ people, families }));
  } catch (e) {
    next(e);
  }
});
router.post('/trees/:treeId/documents', ...heavy.documentUpload, upload.single('file'), async (req, res, next) => {
  let thumbnailPath = null;
  try {
    await assertTree(req.user.id, treeId(req));
    if (!req.file) return res.status(400).json({ error: 'FILE_REQUIRED' });
    const { personId, description, takenDate } = req.body;
    await assertPersonsInTree(treeId(req), [personId]);
    // Тип и отпечаток берутся из самого файла: оригинал хранится как загружен.
    const mimeType = await detectFileType(req.file.path);
    if (!mimeType) throw new Error('UNSUPPORTED_FILE_TYPE');
    const sha256 = await sha256File(req.file.path);
    // Миниатюра делается тем же запросом: отдельный фоновый обработчик здесь
    // избыточен, а карточка персоны должна получить чёткое фото сразу.
    thumbnailPath = await makeThumbnail(req.file.path, mimeType, 'documents');
    const { rows } = await getDb().query(
      `insert into documents
         (tree_id, person_id, original_name, stored_name, mime_type, size_bytes,
          storage_path, thumbnail_path, description, taken_date, sha256)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       returning id, tree_id, person_id, original_name, mime_type, size_bytes,
                 description, taken_date, created_at, sha256`,
      [
        treeId(req),
        personId || null,
        req.file.originalname,
        req.file.filename,
        mimeType,
        req.file.size,
        req.file.path,
        thumbnailPath,
        description || null,
        takenDate || null,
        sha256
      ]
    );
    res.status(201).json({ document: rows[0] });
  } catch (e) {
    if (req.file) await fs.rm(req.file.path, { force: true }).catch(() => {});
    if (thumbnailPath) await fs.rm(thumbnailPath, { force: true }).catch(() => {});
    if (e.message === 'UNSUPPORTED_FILE_TYPE')
      return res.status(400).json({ error: 'UNSUPPORTED_FILE_TYPE' });
    next(e);
  }
});

// Отдача миниатюры для кружка в карточке. Если миниатюры нет — например,
// документ загружен до появления этой возможности — отдаётся оригинал,
// чтобы фотография не пропала.
router.get('/trees/:treeId/documents/:documentId/thumbnail', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query('select * from documents where id=$1 and tree_id=$2', [
      req.params.documentId,
      treeId(req)
    ]);
    if (!rows[0]) return res.status(404).json({ error: 'DOCUMENT_NOT_FOUND' });
    const doc = rows[0];
    const useThumb = Boolean(doc.thumbnail_path);
    const filePath = path.resolve(useThumb ? doc.thumbnail_path : doc.storage_path);
    res.type(useThumb ? 'image/webp' : doc.mime_type);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(filePath);
  } catch (e) {
    next(e);
  }
});
router.get('/trees/:treeId/documents', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      'select d.id,d.tree_id,d.person_id,d.original_name,d.mime_type,d.size_bytes,d.description,d.taken_date,d.ocr_status,d.ocr_text,d.created_at, n.given_name,n.surname from documents d left join persons p on p.id=d.person_id and p.deleted_at is null left join person_names n on n.person_id=p.id and n.is_primary=true where d.tree_id=$1 and ' + generalDocumentSql('d') + ' order by d.created_at desc',
      [treeId(req)]
    );
    res.json({ documents: rows });
  } catch (e) {
    next(e);
  }
});
router.get('/trees/:treeId/documents/:documentId/file', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query('select * from documents where id=$1 and tree_id=$2', [
      req.params.documentId,
      treeId(req)
    ]);
    if (!rows[0]) return res.status(404).json({ error: 'DOCUMENT_NOT_FOUND' });
    const doc = rows[0];
    res.type(doc.mime_type);
    res.setHeader('Content-Disposition', (req.dnaDocumentAccess?.dna ? 'attachment' : 'inline') + '; filename="' + encodeURIComponent(doc.original_name) + '"');
    if (req.dnaDocumentAccess?.dna) { res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); }
    if (!req.dnaDocumentAccess?.dna) res.setHeader('Cache-Control', 'private, max-age=3600');
    if (req.dnaDocumentAccess?.dna && /^dna-[0-9a-f-]+\.enc$/i.test(doc.stored_name || '')) {
      const bytes = await readEncryptedFile(doc.storage_path, { documentId: doc.id, ownerId: req.user.id, kind: 'raw' });
      res.once('finish', () => bytes.fill(0)); res.once('close', () => bytes.fill(0));
      res.removeHeader('ETag');
      res.setHeader('Content-Length', bytes.length);
      return res.end(bytes);
    }
    // Legacy sources are not silently rewritten; only their owner may download them.
    res.sendFile(path.resolve(doc.storage_path));
  } catch (e) {
    next(e);
  }
});
router.patch('/trees/:treeId/documents/:documentId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const d = z
      .object({
        description: z.string().max(500).optional(),
        takenDate: z.string().max(60).optional(),
        personId: z.string().uuid().nullable().optional()
      })
      .parse(req.body);
    await assertPersonsInTree(treeId(req), [d.personId]);
    const { rows } = await getDb().query(
      'update documents set description=coalesce($1,description),taken_date=coalesce($2,taken_date),person_id=coalesce($3,person_id) where id=$4 and tree_id=$5 returning id,tree_id,person_id,original_name,mime_type,size_bytes,description,taken_date,created_at',
      [d.description, d.takenDate, d.personId, req.params.documentId, treeId(req)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'DOCUMENT_NOT_FOUND' });
    res.json({ document: rows[0] });
  } catch (e) {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() });
    next(e);
  }
});
router.delete('/trees/:treeId/documents/:documentId', async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const { rows } = await getDb().query(
      'delete from documents where id=$1 and tree_id=$2 returning storage_path, thumbnail_path',
      [req.params.documentId, treeId(req)]
    );
    if (!rows[0]) return res.status(404).json({ error: 'DOCUMENT_NOT_FOUND' });
    await fs.rm(rows[0].storage_path, { force: true }).catch(() => {});
    if (rows[0].thumbnail_path) await fs.rm(rows[0].thumbnail_path, { force: true }).catch(() => {});
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});
// OCR: бесплатное распознавание текста (Tesseract, без внешнего API-ключа).
// Только для изображений — PDF потребовал бы предварительного рендеринга страниц в картинки.
router.post('/trees/:treeId/documents/:documentId/ocr', ...heavy.ocr, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));
    const doc = (
      await getDb().query('select * from documents where id=$1 and tree_id=$2', [
        req.params.documentId,
        treeId(req)
      ])
    ).rows[0];
    if (!doc) return res.status(404).json({ error: 'DOCUMENT_NOT_FOUND' });
    if (!doc.mime_type.startsWith('image/')) return res.status(400).json({ error: 'OCR_ONLY_FOR_IMAGES' });
    await getDb().query("update documents set ocr_status='processing' where id=$1", [doc.id]);
    const { createWorker } = await import('tesseract.js');
    // Под пользователем node рабочий каталог /app недоступен для записи, а Tesseract
    // по умолчанию кладёт скачанные языковые файлы именно туда: кэш уходит во
    // временный каталог, иначе модели скачивались бы заново при каждом запуске.
    await fs.mkdir(OCR_CACHE_DIR, { recursive: true });
    const worker = await createWorker(['rus', 'deu', 'eng'], 1, { cachePath: OCR_CACHE_DIR });
    try {
      const { data } = await worker.recognize(doc.storage_path);
      await getDb().query("update documents set ocr_text=$1, ocr_status='done' where id=$2", [
        data.text,
        doc.id
      ]);
      res.json({ ocrText: data.text });
    } finally {
      await worker.terminate();
    }
  } catch (e) {
    await markOcrFailed(getDb(), { treeId: treeId(req), documentId: req.params.documentId });
    next(e);
  }
});
export default router;
