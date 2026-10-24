// Личные предпочтения, профиль участника и комментарии к профилю (миграция 033, слова владельца 18.10.2026).
//
// Маршруты (все за requireUser: гостей нет, D13):
//   GET/PATCH /profile-prefs            — мои настройки; дата рождения отдаётся только мне;
//   GET       /members/search?q=        — поиск участников с публичным профилем (2–60 знаков, не более 20);
//   GET       /members/:userId          — профиль участника: имя по правилам показа, диапазон возраста, комментарии;
//   POST      /members/:userId/comments — комментарий (1–1000 знаков);
//   DELETE    /members/comments/:id     — мягкое удаление: автор или владелец профиля.
//
// «Семья» — общее дерево (владелец или строка tree_access у обоих); вычисляется запросом и нигде не записывается
// (AGENTS §6). Поиск по имени для не семьи идёт только по display_name при show_real_name: скрытое имя
// перебором не найти. Несовершеннолетние, заблокированные и без даты рождения не находятся и не открываются.
// Старые маршруты (форум, блог, события, архив, ДНК-совпадения) эта настройка не меняет — это отдельный шаг.
//
// Дату рождения не берём в общий список колонок users (store.js USER_COLUMNS): иначе она попала бы в админку
// и во все publicUser. Читаем отдельным запросом.

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getDb } from './db.js';
import { escapeLike } from './adminPaging.js';
import { sendProfileCommentEmail } from './mailer.js';
import { canViewAvatar } from './user-avatar.js';
import { familyOf } from './family.js';
import {
  SEARCH_LIMIT, preferencesSchema, applyPreferences, todayUtc, ageRange, isAdult, visibleName,
  isProfileVisible, canComment, canShowPhoto, canAuthorComment, shouldNotify, normalizeComment, normalizeSearch
} from './profilePrefs.js';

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
const searchLimiter = perUser(60 * 1000, 30, 'TOO_MANY_REQUESTS');
const commentLimiter = perUser(10 * 60 * 1000, 10, 'TOO_MANY_COMMENTS');

const ROW_SQL = `
  select id, email, name, first_name, last_name, status, avatar_file, avatar_visibility,
         display_name, show_real_name, profile_public, to_char(birth_date, 'YYYY-MM-DD') as birth_date,
         show_age_range, allow_profile_comments, notify_profile_comments
    from users where id = $1`;

function toUser(row) {
  if (!row) return null;
  return {
    id: row.id, email: row.email, name: row.name, firstName: row.first_name, lastName: row.last_name,
    status: row.status, avatarFile: row.avatar_file, avatarVisibility: row.avatar_visibility,
    displayName: row.display_name, showRealName: row.show_real_name, profilePublic: row.profile_public,
    birthDate: row.birth_date, showAgeRange: row.show_age_range,
    allowComments: row.allow_profile_comments, notifyComments: row.notify_profile_comments
  };
}

async function loadUser(id) {
  const { rows } = await getDb().query(ROW_SQL, [id]);
  return toUser(rows[0]);
}

function preferencesOf(user) {
  return {
    profilePublic: user.profilePublic, showRealName: user.showRealName, displayName: user.displayName,
    showAgeRange: user.showAgeRange, birthDate: user.birthDate,
    allowComments: user.allowComments, notifyComments: user.notifyComments
  };
}

// Фото: по настройке видимости фото и, для не-семьи, только при открытом имени и публичном взрослом профиле
// (canShowPhoto). Та же проверка стоит на самой выдаче картинки (avatarAccess.js).
const avatarUrlFor = (user, viewerId, rel = {}) => (
  canViewAvatar(user, viewerId) && canShowPhoto(user, rel, todayUtc()) ? '/api/auth/avatar/' + user.id : null
);

// ---------- мои настройки ----------

router.get('/profile-prefs', async (req, res, next) => {
  try {
    const user = await loadUser(req.user.id);
    if (!user) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    res.json({ preferences: preferencesOf(user) });
  } catch (error) { next(error); }
});

const PREF_COLUMNS = {
  profilePublic: 'profile_public', showRealName: 'show_real_name', displayName: 'display_name',
  showAgeRange: 'show_age_range', birthDate: 'birth_date', allowComments: 'allow_profile_comments',
  notifyComments: 'notify_profile_comments'
};

router.patch('/profile-prefs', async (req, res, next) => {
  try {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'INVALID_INPUT' });
    const patch = parsed.data;
    const user = await loadUser(req.user.id);
    if (!user) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    const result = applyPreferences(preferencesOf(user), patch, todayUtc());
    if (!result.ok) return res.status(400).json({ error: result.error });

    const sets = [];
    const values = [];
    for (const [key, column] of Object.entries(PREF_COLUMNS)) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        values.push(result.merged[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (sets.length) {
      values.push(req.user.id);
      await getDb().query(`update users set ${sets.join(', ')}, updated_at = now() where id = $${values.length}`, values);
    }
    const updated = await loadUser(req.user.id);
    res.json({ preferences: preferencesOf(updated) });
  } catch (error) { next(error); }
});

// ---------- поиск участников ----------

router.get('/members/search', searchLimiter, async (req, res, next) => {
  try {
    const q = normalizeSearch(req.query.q);
    if (!q) return res.status(400).json({ error: 'INVALID_QUERY' });
    const pattern = `%${escapeLike(q)}%`;
    const { rows } = await getDb().query(
      `select u.id, u.name, u.first_name, u.last_name, u.display_name, u.show_real_name,
              u.avatar_file, u.avatar_visibility, u.profile_public,
              to_char(u.birth_date, 'YYYY-MM-DD') as birth_date, f.is_family
         from users u
         cross join lateral (select exists (
           select 1 from trees t
            where (t.owner_id = $1 or exists (select 1 from tree_access a where a.tree_id = t.id and a.user_id = $1))
              and (t.owner_id = u.id or exists (select 1 from tree_access b where b.tree_id = t.id and b.user_id = u.id))
         ) as is_family) f
        where u.id <> $1 and u.profile_public and coalesce(u.status, 'active') = 'active'
          and u.birth_date is not null
          and u.birth_date <= ((now() at time zone 'utc')::date - interval '18 years')::date
          and ((f.is_family and (u.name ilike $2 or u.first_name ilike $2 or u.last_name ilike $2))
            or (not f.is_family and u.show_real_name and u.display_name is not null and u.display_name ilike $2))
        order by u.name, u.id
        limit ${SEARCH_LIMIT}`,
      [req.user.id, pattern]
    );
    res.json({
      members: rows.map((row) => {
        const user = toUser({ ...row, status: 'active' });
        return {
          id: row.id,
          name: visibleName(user, { isFamily: row.is_family }),
          avatarUrl: avatarUrlFor(user, req.user.id, { isFamily: row.is_family })
        };
      })
    });
  } catch (error) { next(error); }
});

// ---------- профиль и комментарии ----------

async function commentsOf(profileUserId, viewerId) {
  const { rows } = await getDb().query(
    `select c.id, c.author_id, c.body, c.created_at,
            a.name, a.first_name, a.last_name, a.display_name, a.show_real_name
       from profile_comments c join users a on a.id = c.author_id
      where c.profile_user_id = $1 and c.deleted_at is null and coalesce(a.status, 'active') = 'active'
        and a.birth_date is not null
        and a.birth_date <= ((now() at time zone 'utc')::date - interval '18 years')::date
      order by c.created_at desc, c.id
      limit 100`,
    [profileUserId]
  );
  const family = await familyOf(viewerId, [...new Set(rows.map((r) => r.author_id))]);
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.created_at,
    authorName: visibleName(
      { name: r.name, firstName: r.first_name, lastName: r.last_name, displayName: r.display_name, showRealName: r.show_real_name },
      { isFamily: family.has(r.author_id), isSelf: r.author_id === viewerId }
    ),
    mine: r.author_id === viewerId,
    canDelete: r.author_id === viewerId || profileUserId === viewerId
  }));
}

// Деревья владельца профиля, на которые можно запросить доступ (миграция 034): приём запросов включён,
// зритель не участник; pending — запрос уже отправлен. Только название и id. Только чтение: доступ выдаёт
// joinRequests.js по решению владельца дерева. Пока миграция 034 не применена, список пуст.
async function joinableTrees(ownerId, viewerId) {
  try {
    const { rows } = await getDb().query(
      `select t.id, t.name,
              exists (select 1 from tree_join_requests r where r.tree_id = t.id and r.user_id = $2 and r.status = 'pending') as pending
         from trees t
        where t.owner_id = $1 and t.allow_join_requests
          and not exists (select 1 from tree_access a where a.tree_id = t.id and a.user_id = $2)
        order by t.created_at, t.id`,
      [ownerId, viewerId]
    );
    return rows.map((r) => ({ id: r.id, name: r.name, pending: r.pending }));
  } catch (error) {
    if (error.code === '42P01' || error.code === '42703') return [];
    throw error;
  }
}

router.get('/members/:userId', async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.userId);
    if (!id.success) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const today = todayUtc();
    const user = await loadUser(id.data);
    const isSelf = Boolean(user) && user.id === req.user.id;
    if (!user || (!isSelf && !isProfileVisible(user, today))) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });

    const isFamily = isSelf ? true : (await familyOf(req.user.id, [user.id])).has(user.id);
    const commentsOpen = isSelf ? user.allowComments : canComment(user, today);
    // Писать могут только участники с датой рождения и 18+; остальным страница подсказывает, что нужно.
    const viewer = isSelf ? user : await loadUser(req.user.id);
    const viewerMayWrite = canAuthorComment(viewer, today);
    res.json({
      profile: {
        id: user.id,
        name: visibleName(user, { isFamily, isSelf }),
        avatarUrl: avatarUrlFor(user, req.user.id, { isFamily, isSelf }),
        ageRange: user.showAgeRange && isAdult(user.birthDate, today) ? ageRange(user.birthDate, today) : null,
        isSelf,
        isFamily: isSelf ? false : isFamily,
        profilePublic: user.profilePublic,
        commentsAllowed: Boolean(commentsOpen) && !isSelf && viewerMayWrite,
        needsBirthDate: Boolean(commentsOpen) && !isSelf && !viewerMayWrite,
        joinableTrees: isSelf ? [] : await joinableTrees(user.id, req.user.id),
        viewerAdult: viewerMayWrite,
        comments: commentsOpen || isSelf ? await commentsOf(user.id, req.user.id) : []
      }
    });
  } catch (error) { next(error); }
});

const commentSchema = z.object({ body: z.string() }).strict();

router.post('/members/:userId/comments', commentLimiter, async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.userId);
    if (!id.success) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    const parsed = commentSchema.safeParse(req.body);
    const body = parsed.success ? normalizeComment(parsed.data.body) : null;
    if (!body) return res.status(400).json({ error: 'INVALID_COMMENT' });
    if (id.data === req.user.id) return res.status(400).json({ error: 'CANNOT_COMMENT_SELF' });

    const today = todayUtc();
    const target = await loadUser(id.data);
    if (!target || !isProfileVisible(target, today)) return res.status(404).json({ error: 'PROFILE_NOT_FOUND' });
    if (!canComment(target, today)) return res.status(403).json({ error: 'COMMENTS_DISABLED' });
    // Автор — только с датой рождения и 18+: несовершеннолетний не показывается никому, в том числе именем.
    if (!canAuthorComment(await loadUser(req.user.id), today)) return res.status(403).json({ error: 'AUTHOR_NOT_ADULT' });

    const { rows } = await getDb().query(
      'insert into profile_comments (profile_user_id, author_id, body) values ($1, $2, $3) returning id, created_at',
      [target.id, req.user.id, body]
    );
    // Письмо без текста комментария и без имени автора: имя могло быть скрыто его настройкой.
    if (shouldNotify(target, today)) {
      sendProfileCommentEmail(target.email).catch((error) => console.error('[profiles] письмо о комментарии не отправлено:', error.message));
    }
    res.status(201).json({ comment: { id: rows[0].id, createdAt: rows[0].created_at } });
  } catch (error) { next(error); }
});

router.delete('/members/comments/:commentId', async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.commentId);
    if (!id.success) return res.status(404).json({ error: 'COMMENT_NOT_FOUND' });
    const { rowCount } = await getDb().query(
      `update profile_comments set deleted_at = now()
        where id = $1 and deleted_at is null and (author_id = $2 or profile_user_id = $2)`,
      [id.data, req.user.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'COMMENT_NOT_FOUND' });
    res.status(204).end();
  } catch (error) { next(error); }
});

export default router;
