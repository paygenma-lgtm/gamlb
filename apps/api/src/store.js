import { getDb } from './db.js';
import { escapeLike } from './adminPaging.js';

const USER_COLUMNS = `
  id, number, email, name, last_name as "lastName", first_name as "firstName",
  patronymic, address, password_hash as "passwordHash", provider,
  provider_id as "providerId", avatar, avatar_file as "avatarFile",
  avatar_visibility as "avatarVisibility", role, status,
  email_verified as "emailVerified", email_verify_code_hash as "emailVerifyCodeHash",
  email_verify_expires as "emailVerifyExpires",
  session_version as "sessionVersion",
  totp_secret_enc as "totpSecretEnc", totp_enabled as "totpEnabled",
  totp_backup_hashes as "totpBackupHashes",
  created_at as "createdAt", updated_at as "updatedAt"
`;

export async function findUserByEmail(email) {
  const db = getDb();
  const { rows } = await db.query(`select ${USER_COLUMNS} from users where email = $1`, [email.toLowerCase()]);
  return rows[0] || null;
}

export async function findUserByGoogleId(providerId) {
  const db = getDb();
  const { rows } = await db.query(`select ${USER_COLUMNS} from users where provider = 'google' and provider_id = $1`, [providerId]);
  return rows[0] || null;
}

export async function findUserById(id) {
  const db = getDb();
  const { rows } = await db.query(`select ${USER_COLUMNS} from users where id = $1`, [id]);
  return rows[0] || null;
}

export async function listUsers() {
  const db = getDb();
  const { rows } = await db.query(`select ${USER_COLUMNS} from users order by created_at desc`);
  return rows;
}

/** Страница пользователей для админки: поиск по имени и почте, статус, всего по тем же условиям. */
export async function listUsersPage({ q, status, limit, offset }) {
  const db = getDb();
  const where = [];
  const params = [];
  if (q) {
    params.push(`%${escapeLike(q)}%`);
    where.push(`(name ilike $${params.length} or email ilike $${params.length})`);
  }
  if (status) {
    params.push(status);
    where.push(`status = $${params.length}`);
  }
  const condition = where.length ? `where ${where.join(' and ')}` : '';
  const total = (await db.query(`select count(*)::int as n from users ${condition}`, params)).rows[0].n;
  const { rows } = await db.query(
    `select ${USER_COLUMNS} from users ${condition} order by created_at desc, id limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, limit, offset]
  );
  return { rows, total };
}

export async function listUsersByIds(ids) {
  if (!ids.length) return [];
  const db = getDb();
  const { rows } = await db.query(`select ${USER_COLUMNS} from users where id = any($1::uuid[])`, [ids]);
  return rows;
}

export async function createUser(data) {
  const db = getDb();
  const { rows } = await db.query(
    `insert into users (
       email, name, last_name, first_name, patronymic, address,
       password_hash, provider, provider_id, avatar, role, status,
       email_verified, email_verify_code_hash, email_verify_expires
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     returning ${USER_COLUMNS}`,
    [
      data.email.toLowerCase(),
      data.name,
      data.lastName || null,
      data.firstName || null,
      data.patronymic || null,
      data.address || null,
      data.passwordHash || null,
      data.provider || 'password',
      data.providerId || null,
      data.avatar || null,
      data.role || 'user',
      data.status || 'active',
      data.emailVerified || false,
      data.emailVerifyCodeHash || null,
      data.emailVerifyExpires || null
    ]
  );
  const created = rows[0];

  // Приглашения, отправленные на этот адрес до регистрации, принимаются сразу:
  // доступ к дереву открывается, приглашение помечается принятым.
  try {
    const { rows: invites } = await db.query(
      'select id, tree_id, invited_by from tree_invitations where email=$1 and accepted_at is null',
      [created.email]
    );
    for (const inv of invites) {
      await db.query(
        'insert into tree_access(tree_id,user_id,granted_by) values($1,$2,$3) on conflict (tree_id,user_id) do nothing',
        [inv.tree_id, created.id, inv.invited_by]
      );
      await db.query('update tree_invitations set accepted_at=now() where id=$1', [inv.id]);
    }
  } catch (err) {
    console.error('[invitations] не удалось применить приглашения:', err.message);
  }

  return created;
}

const PATCHABLE_COLUMNS = {
  name: 'name', lastName: 'last_name', firstName: 'first_name', patronymic: 'patronymic',
  address: 'address', passwordHash: 'password_hash', avatar: 'avatar',
  avatarFile: 'avatar_file', avatarVisibility: 'avatar_visibility', role: 'role',
  status: 'status', emailVerified: 'email_verified', providerId: 'provider_id',
  emailVerifyCodeHash: 'email_verify_code_hash', emailVerifyExpires: 'email_verify_expires',
  // totpBackupHashes передаётся строкой JSON (jsonb), массив pg превратил бы в массив SQL.
  totpSecretEnc: 'totp_secret_enc', totpEnabled: 'totp_enabled', totpBackupHashes: 'totp_backup_hashes'
};

export async function updateUser(id, patch) {
  const db = getDb();
  const sets = [];
  const values = [];
  let i = 1;
  for (const [key, column] of Object.entries(PATCHABLE_COLUMNS)) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) {
      sets.push(`${column} = $${i}`);
      values.push(patch[key]);
      i++;
    }
  }
  if (sets.length === 0) return findUserById(id);
  sets.push(`updated_at = now()`);
  values.push(id);
  const { rows } = await db.query(
    `update users set ${sets.join(', ')} where id = $${i} returning ${USER_COLUMNS}`,
    values
  );
  return rows[0] || null;
}

export function publicUser(user) {
  if (!user) return null;
  const { passwordHash, providerId, emailVerifyCodeHash, emailVerifyExpires, sessionVersion, totpSecretEnc, totpBackupHashes, ...safe } = user;
  return safe;
}

/**
 * Отзывает все выданные пользователю сессии: увеличивает номер версии.
 * Возвращает новый номер или null, если такого пользователя нет.
 */
export async function bumpSessionVersion(userId) {
  const { rows } = await getDb().query(
    'update users set session_version = session_version + 1 where id = $1 returning session_version as "sessionVersion"',
    [userId]
  );
  return rows[0] ? rows[0].sessionVersion : null;
}

// ============ PASSWORD RESET CODES ============

export async function createPasswordReset(userId, codeHash, expiresAt) {
  const db = getDb();
  const { rows } = await db.query(
    `insert into password_resets (user_id, code_hash, expires_at) values ($1,$2,$3) returning id, user_id as "userId", expires_at as "expiresAt"`,
    [userId, codeHash, expiresAt]
  );
  return rows[0];
}

export async function findActivePasswordResets(userId) {
  const db = getDb();
  const { rows } = await db.query(
    `select id, code_hash as "codeHash", expires_at as "expiresAt"
     from password_resets
     where user_id = $1 and used_at is null and expires_at > now()
     order by created_at desc`,
    [userId]
  );
  return rows;
}

export async function markPasswordResetUsed(id) {
  const db = getDb();
  await db.query('update password_resets set used_at = now() where id = $1', [id]);
}

// ============ PLANS API ============

export async function getAllPlans() {
  const db = getDb();
  try {
    const { rows } = await db.query('select id, name, price, currency, max_people, max_trees, max_sources, features, is_active from plans where is_active = true order by price asc');
    return rows;
  } catch (error) {
    console.error('Error fetching plans:', error.message);
    return [];
  }
}

export async function getPlanById(planId) {
  const db = getDb();
  try {
    const { rows } = await db.query('select id, name, price, currency, max_people, max_trees, max_sources, features, is_active from plans where id = $1', [planId]);
    return rows[0] || null;
  } catch (error) {
    console.error('Error fetching plan:', error.message);
    return null;
  }
}

export async function getPlanByName(name) {
  const db = getDb();
  try {
    const { rows } = await db.query('select id, name, price, currency, max_people, max_trees, max_sources, features, is_active from plans where name = $1 and is_active = true', [name]);
    return rows[0] || null;
  } catch (error) {
    console.error('Error fetching plan by name:', error.message);
    return null;
  }
}

export async function getUserPlan(userId) {
  const db = getDb();
  try {
    const { rows } = await db.query(`
      select up.id, up.user_id as "userId", up.plan_id as "planId", up.status,
             up.started_at as "startedAt", up.expires_at as "expiresAt",
             p.name as plan_name, p.price, p.currency, p.features, p.max_people, p.max_trees, p.max_sources
      from user_plans up
      join plans p on p.id = up.plan_id
      where up.user_id = $1 and up.status = 'active'
      order by up.started_at desc
      limit 1
    `, [userId]);
    return rows[0] || null;
  } catch (error) {
    console.error('Error fetching user plan:', error.message);
    return null;
  }
}

export async function assignPlanToUser(userId, planId) {
  const db = getDb();
  try {
    const { rows } = await db.query(`
      insert into user_plans (user_id, plan_id, status, expires_at)
      values ($1, $2, 'active', null)
      on conflict (user_id, plan_id) do update
      set status = 'active', started_at = now()
      returning id, user_id as "userId", plan_id as "planId", status, started_at as "startedAt", expires_at as "expiresAt"
    `, [userId, planId]);
    return rows[0];
  } catch (error) {
    console.error('Error assigning plan:', error.message);
    throw error;
  }
}

export async function cancelUserPlan(userId, planId) {
  const db = getDb();
  try {
    const { rows } = await db.query(`
      update user_plans
      set status = 'cancelled'
      where user_id = $1 and plan_id = $2
      returning id, status
    `, [userId, planId]);
    return rows[0] || null;
  } catch (error) {
    console.error('Error cancelling plan:', error.message);
    throw error;
  }
}
