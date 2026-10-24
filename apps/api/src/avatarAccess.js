// Фото участника другому человеку (решения владельца 18.10.2026): не-семье фото показывается только при
// открытом имени (show_real_name и непустое display_name) И публичном взрослом профиле (профиль публичный,
// аккаунт активен, дата рождения есть и 18+); семье и самому себе — по обычной настройке видимости фото.
// Проверка стоит и на странице «Участники», и на самой выдаче картинки, чтобы её нельзя было обойти прямой
// ссылкой /api/auth/avatar/<id>. Дата рождения читается строкой YYYY-MM-DD (to_char), иначе драйвер вернул бы
// Date и возраст не посчитался бы.

import { getDb } from './db.js';
import { familyOf } from './family.js';
import { canShowPhoto, todayUtc } from './profilePrefs.js';

export async function memberPhotoAllowed(viewerId, ownerId) {
  if (viewerId === ownerId) return true;
  let rows;
  try {
    ({ rows } = await getDb().query(
      `select show_real_name, display_name, profile_public, coalesce(status, 'active') as status,
              to_char(birth_date, 'YYYY-MM-DD') as birth_date
         from users where id = $1`,
      [ownerId]
    ));
  } catch (error) {
    // Миграция 033 ещё не применена (нет колонок): профилей и открытых имён нет, чужое фото не отдаётся.
    if (error.code === '42703') return false;
    throw error;
  }
  if (!rows[0]) return false;
  const isFamily = (await familyOf(viewerId, [ownerId])).has(ownerId);
  const owner = {
    showRealName: rows[0].show_real_name,
    displayName: rows[0].display_name,
    profilePublic: rows[0].profile_public,
    status: rows[0].status,
    birthDate: rows[0].birth_date
  };
  return canShowPhoto(owner, { isFamily }, todayUtc());
}
