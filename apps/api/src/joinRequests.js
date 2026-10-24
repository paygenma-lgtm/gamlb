// Запросы на присоединение к дереву (миграция 034, слова владельца 18.10.2026).
//
// Маршруты (все за requireUser, гостей нет — D13):
//   GET/PATCH /trees/:treeId/access-settings          — приём запросов и письма (только владелец дерева);
//   GET       /trees/:treeId/join-requests            — ожидающие запросы (только владелец);
//   POST      /trees/:treeId/join-requests            — подать запрос (взрослый участник с датой рождения);
//   POST      /trees/:treeId/join-requests/:id/accept — принять: статус и строка tree_access в ОДНОЙ транзакции;
//   POST      /trees/:treeId/join-requests/:id/decline
//
// Доступ выдаётся только явным «принять» владельца и только на чтение (как приглашение). Вся запись в tree_access
// из этой функции живёт здесь. Чужое, несуществующее и не принимающее запросы дерево отвечают одинаково (404).
// Владелец видит запросившего по правилам visibleName (display_name при show_real_name, иначе инициалы; семье — полное
// имя) и его сообщение; e-mail и дату рождения не видит. Письмо владельцу без имени и текста.

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getDb, withTransaction } from './db.js';
import { familyOf } from './family.js';
import { sendJoinRequestEmail } from './mailer.js';
import { todayUtc, canAuthorComment, visibleName } from './profilePrefs.js';
import { normalizeJoinMessage, decideJoin, shouldMailOwner, applyJoinSettings, decisionMessage } from './joinRules.js';

const router = Router();
const uuid = z.string().uuid();

const perUser = (windowMs, limit, error) => rateLimit({
  windowMs,
  limit,
  keyGenerator: (req) => req.user.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error }
});
// Лимиты навешиваются на каждый маршрут отдельно, а не на весь роутер: роутер смонтирован под общим /api,
// и общий лимит задевал бы соседние маршруты (например, страницу ДНК).
const callLimiter = perUser(60 * 1000, 60, 'TOO_MANY_REQUESTS');
const createLimiter = perUser(60 * 60 * 1000, 30, 'TOO_MANY_REQUESTS'); // грубый слой; точный лимит считается по базе

const notFound = (res) => res.status(404).json({ error: 'TREE_NOT_FOUND' });

async function ownedTree(treeId, userId, db = getDb()) {
  const { rows } = await db.query(
    'select id, name, allow_join_requests, notify_join_requests from trees where id = $1 and owner_id = $2',
    [treeId, userId]
  );
  return rows[0] || null;
}

const settingsOf = (tree) => ({ allowJoinRequests: tree.allow_join_requests, notifyJoinRequests: tree.notify_join_requests });

// ---------- настройки приёма запросов ----------

router.get('/trees/:treeId/access-settings', callLimiter, async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.treeId);
    if (!id.success) return notFound(res);
    const tree = await ownedTree(id.data, req.user.id);
    if (!tree) return notFound(res);
    res.json({ settings: settingsOf(tree) });
  } catch (error) { next(error); }
});

const settingsSchema = z.object({ allowJoinRequests: z.boolean(), notifyJoinRequests: z.boolean() }).partial().strict();

router.patch('/trees/:treeId/access-settings', callLimiter, async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.treeId);
    if (!id.success) return notFound(res);
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
    const tree = await ownedTree(id.data, req.user.id);
    if (!tree) return notFound(res);
    const result = applyJoinSettings(settingsOf(tree), parsed.data);
    if (!result.ok) return res.status(400).json({ error: result.error });
    await getDb().query(
      'update trees set allow_join_requests = $1, notify_join_requests = $2 where id = $3 and owner_id = $4',
      [result.merged.allowJoinRequests, result.merged.notifyJoinRequests, tree.id, req.user.id]
    );
    res.json({ settings: result.merged });
  } catch (error) { next(error); }
});

// ---------- ожидающие запросы (владелец) ----------

router.get('/trees/:treeId/join-requests', callLimiter, async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.treeId);
    if (!id.success) return notFound(res);
    const tree = await ownedTree(id.data, req.user.id);
    if (!tree) return notFound(res);
    const { rows } = await getDb().query(
      `select r.id, r.user_id, r.message, r.created_at, u.name, u.first_name, u.last_name, u.display_name, u.show_real_name
         from tree_join_requests r join users u on u.id = r.user_id
        where r.tree_id = $1 and r.status = 'pending' and coalesce(u.status, 'active') = 'active'
        order by r.created_at, r.id
        limit 100`,
      [tree.id]
    );
    const family = await familyOf(req.user.id, [...new Set(rows.map((r) => r.user_id))]);
    res.json({
      requests: rows.map((r) => ({
        id: r.id,
        message: r.message,
        createdAt: r.created_at,
        name: visibleName(
          { name: r.name, firstName: r.first_name, lastName: r.last_name, displayName: r.display_name, showRealName: r.show_real_name },
          { isFamily: family.has(r.user_id) }
        )
      }))
    });
  } catch (error) { next(error); }
});

// ---------- подать запрос ----------

const requestSchema = z.object({ message: z.string().nullable().optional() }).strict();

router.post('/trees/:treeId/join-requests', callLimiter, createLimiter, async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.treeId);
    if (!id.success) return notFound(res);
    const parsed = requestSchema.safeParse(req.body || {});
    const message = parsed.success ? normalizeJoinMessage(parsed.data.message) : { ok: false };
    if (!message.ok) return res.status(400).json({ error: 'INVALID_MESSAGE' });
    const userId = req.user.id;
    const today = todayUtc();

    const outcome = await withTransaction(async (db) => {
      // Один запрос от пользователя за раз: счётчики ниже считаются и вставка идёт под замком на пользователя.
      await db.query('select pg_advisory_xact_lock(hashtext($1))', [userId]);
      const treeRow = (await db.query(
        `select t.id, t.owner_id, t.allow_join_requests, t.notify_join_requests, o.email as owner_email,
                coalesce(o.status, 'active') = 'active' as owner_active
           from trees t join users o on o.id = t.owner_id where t.id = $1`,
        [id.data]
      )).rows[0];
      if (!treeRow || !treeRow.allow_join_requests) return { decision: { ok: false, status: 404, error: 'TREE_NOT_FOUND' } };

      const requester = (await db.query(
        "select to_char(birth_date, 'YYYY-MM-DD') as birth_date from users where id = $1", [userId]
      )).rows[0];
      const counts = (await db.query(
        `select
           exists (select 1 from tree_access where tree_id = $1 and user_id = $2) as is_member,
           exists (select 1 from tree_join_requests where tree_id = $1 and user_id = $2 and status = 'pending') as has_pending,
           exists (select 1 from tree_join_requests where tree_id = $1 and user_id = $2 and status <> 'pending'
                    and decided_at > now() - interval '24 hours') as in_cooldown,
           (select count(*)::int from tree_join_requests where user_id = $2 and created_at > now() - interval '1 hour') as hourly,
           (select count(*)::int from tree_join_requests where user_id = $2 and status = 'pending') as pending_total`,
        [id.data, userId]
      )).rows[0];

      const decision = decideJoin({
        treeAllows: true,
        isOwner: treeRow.owner_id === userId,
        isMember: counts.is_member,
        requesterAdult: canAuthorComment({ birthDate: requester && requester.birth_date }, today),
        hasPending: counts.has_pending,
        inCooldown: counts.in_cooldown,
        hourlyCount: counts.hourly,
        pendingCount: counts.pending_total
      });
      if (!decision.ok) return { decision };

      let created;
      try {
        created = (await db.query(
          'insert into tree_join_requests (tree_id, user_id, message) values ($1, $2, $3) returning id, created_at',
          [id.data, userId, message.value]
        )).rows[0];
      } catch (error) {
        if (error.code === '23505') return { decision: { ok: false, status: 409, error: 'ALREADY_PENDING' } };
        throw error;
      }
      const countLast24h = (await db.query(
        `select count(*)::int as n from tree_join_requests r join trees t on t.id = r.tree_id
          where t.owner_id = $1 and r.created_at > now() - interval '24 hours'`,
        [treeRow.owner_id]
      )).rows[0].n;
      return {
        decision,
        created,
        mailTo: shouldMailOwner({ notifyEnabled: treeRow.notify_join_requests, ownerActive: treeRow.owner_active, countLast24h })
          ? treeRow.owner_email : null
      };
    });

    if (!outcome.decision.ok) return res.status(outcome.decision.status).json({ error: outcome.decision.error });
    // Письмо — после коммита: сбой отправки не отменяет запрос. Без имени и без текста сообщения.
    if (outcome.mailTo) {
      sendJoinRequestEmail(outcome.mailTo).catch((error) => console.error('[joinRequests] письмо не отправлено:', error.message));
    }
    res.status(201).json({ request: { id: outcome.created.id, createdAt: outcome.created.created_at } });
  } catch (error) { next(error); }
});

// ---------- решение владельца ----------

async function decide(req, res, next, accept) {
  try {
    const treeId = uuid.safeParse(req.params.treeId);
    const requestId = uuid.safeParse(req.params.requestId);
    if (!treeId.success || !requestId.success) return notFound(res);
    const outcome = await withTransaction(async (db) => {
      const tree = await ownedTree(treeId.data, req.user.id, db);
      if (!tree) return { status: 404, error: 'TREE_NOT_FOUND' };
      const row = (await db.query(
        'select id, user_id, status from tree_join_requests where id = $1 and tree_id = $2 for update',
        [requestId.data, tree.id]
      )).rows[0];
      if (!row) return { status: 404, error: 'REQUEST_NOT_FOUND' };
      if (row.status !== 'pending') return { status: 409, error: 'ALREADY_DECIDED' };
      await db.query(
        'update tree_join_requests set status = $1, decided_at = now(), decided_by = $2 where id = $3',
        [accept ? 'accepted' : 'declined', req.user.id, row.id]
      );
      if (accept) {
        await db.query(
          'insert into tree_access (tree_id, user_id, granted_by) values ($1, $2, $3) on conflict (tree_id, user_id) do nothing',
          [tree.id, row.user_id, req.user.id]
        );
      }
      return { status: 204, requesterId: row.user_id };
    });
    if (outcome.status === 204) {
      // Уведомление запросившему — после коммита и без отправителя (sender_id = null): через отправителя
      // сообщение отдало бы полное имя владельца, а у него может быть скрыто. Сбой записи не отменяет решение.
      const message = decisionMessage(accept);
      getDb().query(
        `insert into messages (recipient_id, sender_id, title, body)
         select $1, null, $2, $3 where exists (select 1 from users where id = $1 and coalesce(status, 'active') = 'active')`,
        [outcome.requesterId, message.title, message.body]
      ).catch((error) => console.error('[joinRequests] сообщение о решении не записано:', error.message));
      return res.status(204).end();
    }
    res.status(outcome.status).json({ error: outcome.error });
  } catch (error) { next(error); }
}

router.post('/trees/:treeId/join-requests/:requestId/accept', callLimiter, (req, res, next) => decide(req, res, next, true));
router.post('/trees/:treeId/join-requests/:requestId/decline', callLimiter, (req, res, next) => decide(req, res, next, false));

export default router;
