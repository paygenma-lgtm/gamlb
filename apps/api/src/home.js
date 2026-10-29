// Раздел «Главное»: лента активности дерева, участники и приглашения,
// ближайшие дни рождения и годовщины.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getDb } from './db.js';
import { sendMail } from './mailer.js';
import { notLivingSql, privateDisplayName, PRIVACY_PRIVATE } from './privacy.js';

const router = Router();

// Приглашение отправляет письмо с домена проекта на любой адрес, а имя приглашающего и
// название дерева задаёт сам пользователь. Без потолка это канал спама и фишинга, из-за
// которого провайдер почты мог бы закрыть отправку всему сайту, в том числе кодам входа.
// Решение владельца 29.10.2026: 20 приглашений в сутки на пользователя. Считаются ВСЕ
// запросы, а не только успешные: с skipFailedRequests библиотека возвращает единицу, если
// клиент оборвал соединение до ответа, а письмо к тому времени уже ушло, и лимит обходился
// бы быстрым обрывом (находка Контролёра 29.10.2026).
export const INVITATIONS_PER_DAY = 20;
export const inviteLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: INVITATIONS_PER_DAY,
  keyGenerator: (req) => req.user.id,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: 'TOO_MANY_REQUESTS' })
});

function treeId(req) { return req.params.treeId; }

async function assertOwner(ownerId, id) {
  const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, ownerId]);
  if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; }
  return rows[0];
}

// Чтение разрешено владельцу и тем, кому открыт просмотр через tree_access.
async function assertRead(userId, id) {
  const { rows } = await getDb().query(
    `select t.* from trees t
     left join tree_access a on a.tree_id = t.id and a.user_id = $2
     where t.id = $1 and (t.owner_id = $2 or a.user_id is not null)`,
    [id, userId]
  );
  if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; }
  return rows[0];
}

/**
 * Запись в ленту активности. Никогда не роняет основной запрос:
 * сбой журнала не должен отменять уже выполненное изменение данных.
 */
export async function logActivity({ treeId: tid, userId, action, entityType, entityId, summary }) {
  try {
    await getDb().query(
      `insert into activity_log(tree_id,user_id,action,entity_type,entity_id,summary)
       values ($1,$2,$3,$4,$5,$6)`,
      [tid, userId || null, action, entityType, entityId || null, summary || null]
    );
  } catch (err) {
    console.error('[activity] запись не сохранена:', err.message);
  }
}

router.get('/trees/:treeId/activity', async (req, res, next) => {
  try {
    const tree = await assertRead(req.user.id, treeId(req));
    const isOwner = tree.owner_id === req.user.id;
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    // Подпись записи о человеке — его имя на момент добавления. Для того, кто
    // не владеет деревом, она сверяется с тем, каков человек сейчас (решение
    // владельца 02.10: чужим живые не показываются нигде): живой —
    // «<Private> Фамилия», скрытый или удалённый — без подписи. Адрес почты
    // приглашённого — тоже только владельцу. В базе записи не меняются.
    const { rows } = await getDb().query(
      `select l.id, l.action, l.entity_type, l.entity_id, l.summary, l.created_at,
              u.name as user_name,
              p.id is not null and p.deleted_at is null
                and p.privacy_status <> '${PRIVACY_PRIVATE}' as person_open,
              p.id is not null and ${notLivingSql('p')} as person_not_living,
              n.surname as person_surname
       from activity_log l
       left join users u on u.id = l.user_id
       left join persons p on l.entity_type = 'person' and p.id = l.entity_id and p.tree_id = l.tree_id
       left join person_names n on n.person_id = p.id and n.is_primary = true
       where l.tree_id = $1
       order by l.created_at desc
       limit $2`,
      [treeId(req), limit]
    );
    const activity = rows.map(({ person_open: open, person_not_living: notLiving, person_surname: surname, ...item }) => {
      if (isOwner) return item;
      if (item.entity_type === 'member') return { ...item, summary: null };
      if (item.entity_type !== 'person' || !item.summary) return item;
      if (!open) return { ...item, summary: null };
      if (!notLiving) return { ...item, summary: privateDisplayName(surname) };
      return item;
    });
    res.json({ activity });
  } catch (e) { next(e); }
});

// Участники: те, кому открыт просмотр, плюс ещё не принятые приглашения.
router.get('/trees/:treeId/members', async (req, res, next) => {
  try {
    const tree = await assertOwner(req.user.id, treeId(req));
    const owner = (await getDb().query('select id, name, email from users where id=$1', [tree.owner_id])).rows[0];
    const { rows: members } = await getDb().query(
      `select a.user_id, u.email, u.name, a.created_at
       from tree_access a join users u on u.id = a.user_id
       where a.tree_id = $1 order by a.created_at`,
      [treeId(req)]
    );
    const { rows: invitations } = await getDb().query(
      `select id, email, created_at from tree_invitations
       where tree_id = $1 and accepted_at is null order by created_at`,
      [treeId(req)]
    );
    res.json({ owner, members, invitations });
  } catch (e) { next(e); }
});

// Приглашение по почте. Зарегистрированному сразу выдаём доступ,
// незнакомому адресу — сохраняем приглашение до его регистрации.
router.post('/trees/:treeId/invitations', inviteLimiter, async (req, res, next) => {
  try {
    const tree = await assertOwner(req.user.id, treeId(req));
    const data = z.object({ email: z.string().trim().toLowerCase().email() }).parse(req.body);
    const target = (await getDb().query('select id, email, name from users where email=$1', [data.email])).rows[0];
    const inviter = req.user.name || 'Пользователь GAMLB';

    if (target) {
      if (target.id === req.user.id) return res.status(400).json({ error: 'CANNOT_INVITE_SELF' });
      await getDb().query(
        'insert into tree_access(tree_id,user_id,granted_by) values($1,$2,$3) on conflict (tree_id,user_id) do nothing',
        [treeId(req), target.id, req.user.id]
      );
      await getDb().query(
        'insert into messages(recipient_id,sender_id,title,body) values($1,$2,$3,$4)',
        [target.id, req.user.id, 'Вам открыли доступ к дереву',
         inviter + ' открыл(а) вам доступ на просмотр дерева «' + tree.name + '».']
      ).catch(() => {});
    } else {
      await getDb().query(
        `insert into tree_invitations(tree_id,email,invited_by) values($1,$2,$3)
         on conflict (tree_id,email) do nothing`,
        [treeId(req), data.email, req.user.id]
      );
    }

    sendMail({
      to: data.email,
      subject: 'Приглашение в семейное древо на GAMLB',
      text: inviter + ' приглашает вас в семейное древо «' + tree.name + '» на gamlb.org.' +
            (target ? ' Доступ уже открыт — зайдите в свой кабинет.' : ' Зарегистрируйтесь на этот адрес, и доступ откроется автоматически.')
    }).catch(() => {});

    await logActivity({
      treeId: treeId(req), userId: req.user.id, action: 'invite',
      entityType: 'member', summary: data.email
    });
    res.status(201).json({ ok: true, registered: Boolean(target) });
  } catch (e) { if (e instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', details: e.flatten() }); next(e); }
});

router.delete('/trees/:treeId/invitations/:invitationId', async (req, res, next) => {
  try {
    await assertOwner(req.user.id, treeId(req));
    await getDb().query('delete from tree_invitations where id=$1 and tree_id=$2', [req.params.invitationId, treeId(req)]);
    res.status(204).end();
  } catch (e) { next(e); }
});

// Из даты в свободной форме берём месяц и день; год для годовщины не важен.
function monthDay(value) {
  const str = String(value || '');
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  m = str.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (m) return { year: Number(m[3]), month: Number(m[2]), day: Number(m[1]) };
  return null;
}

// Сколько дней до ближайшего повторения этой даты, считая от сегодня.
function daysUntil(month, day, today) {
  const year = today.getFullYear();
  let next = new Date(Date.UTC(year, month - 1, day));
  const start = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  if (next < start) next = new Date(Date.UTC(year + 1, month - 1, day));
  return Math.round((next - start) / 86400000);
}

router.get('/trees/:treeId/anniversaries', async (req, res, next) => {
  try {
    const tree = await assertRead(req.user.id, treeId(req));
    // Тому, кто не владеет деревом, — только годовщины свадеб умерших и не
    // скрытых; дни рождения здесь выдаются лишь живым, поэтому их нет совсем
    // (решение владельца 02.10: чужим живые не показываются нигде).
    const isOwner = tree.owner_id === req.user.id;
    const within = Math.min(Number(req.query.days) || 60, 366);
    const today = new Date();

    const { rows: people } = await getDb().query(
      `select p.id, n.given_name, n.surname,
              b.date_original as birth_date, d.date_original as death_date
       from persons p
       left join person_names n on n.person_id = p.id and n.is_primary = true
       left join events b on b.person_id = p.id and b.event_type = 'birth'
       left join events d on d.person_id = p.id and d.event_type = 'death'
       where p.tree_id = $1 and p.deleted_at is null`,
      [treeId(req)]
    );

    const items = [];
    for (const p of people) {
      // День рождения умерших не показываем — это годовщина, а не праздник.
      if (p.death_date) continue;
      if (!isOwner) continue;
      const md = monthDay(p.birth_date);
      if (!md) continue;
      const inDays = daysUntil(md.month, md.day, today);
      if (inDays > within) continue;
      items.push({
        type: 'birthday',
        personId: p.id,
        name: [p.given_name, p.surname].filter(Boolean).join(' '),
        date: p.birth_date,
        turns: today.getFullYear() + (inDays > 0 && md.month < today.getMonth() + 1 ? 1 : 0) - md.year,
        inDays
      });
    }

    const { rows: marriages } = await getDb().query(
      `select r.id, r.marriage_date,
              na.given_name as a_given, na.surname as a_surname,
              nb.given_name as b_given, nb.surname as b_surname,
              (${notLivingSql('pa')} and pa.privacy_status <> '${PRIVACY_PRIVATE}'
                and ${notLivingSql('pb')} and pb.privacy_status <> '${PRIVACY_PRIVATE}') as both_open
       from relationships r
       join persons pa on pa.id = r.from_person_id
       join persons pb on pb.id = r.to_person_id
       left join person_names na on na.person_id = pa.id and na.is_primary = true
       left join person_names nb on nb.person_id = pb.id and nb.is_primary = true
       where r.tree_id = $1 and r.relation_type = 'spouse' and r.marriage_date is not null
         and r.deleted_at is null and pa.deleted_at is null and pb.deleted_at is null`,
      [treeId(req)]
    );
    for (const r of marriages) {
      if (!isOwner && !r.both_open) continue;
      const md = monthDay(r.marriage_date);
      if (!md) continue;
      const inDays = daysUntil(md.month, md.day, today);
      if (inDays > within) continue;
      items.push({
        type: 'anniversary',
        relationshipId: r.id,
        name: [r.a_given, r.a_surname].filter(Boolean).join(' ') + ' — ' + [r.b_given, r.b_surname].filter(Boolean).join(' '),
        date: r.marriage_date,
        turns: today.getFullYear() - md.year,
        inDays
      });
    }

    items.sort((a, b) => a.inDays - b.inDays);
    res.json({ anniversaries: items });
  } catch (e) { next(e); }
});

export default router;
