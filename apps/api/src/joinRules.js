// Запросы на присоединение к дереву (миграция 034): чистые правила без базы. Лимиты — оценки без данных о
// поведении людей (аналог лимитов почты в server.js); меняются здесь в одном месте.

export const JOIN_MESSAGE_MAX = 300;
export const JOIN_HOURLY_LIMIT = 5;
export const JOIN_COOLDOWN_HOURS = 24;
export const JOIN_MAX_PENDING_PER_USER = 20;
export const JOIN_OWNER_MAIL_PER_DAY = 10;

/**
 * Сообщение запросившего: пробелы по краям обрезаются, пустое — null, больше 300 символов (символы, а не
 * единицы UTF-16) — ошибка. Возвращает {ok:true, value} или {ok:false}.
 */
export function normalizeJoinMessage(message) {
  if (message === undefined || message === null) return { ok: true, value: null };
  if (typeof message !== 'string') return { ok: false };
  const text = message.trim();
  if (text === '') return { ok: true, value: null };
  if (Array.from(text).length > JOIN_MESSAGE_MAX) return { ok: false };
  return { ok: true, value: text };
}

/**
 * Можно ли подать запрос. Порядок проверок важен: сначала всё, что раскрывало бы существование или настройку
 * чужого дерева (одинаковый 404), потом проверки самого запросившего.
 * @param {object} s  treeAllows, isOwner, isMember, requesterAdult, hasPending, inCooldown, hourlyCount, pendingCount
 */
export function decideJoin(s) {
  if (!s.treeAllows) return { ok: false, status: 404, error: 'TREE_NOT_FOUND' };
  if (s.isOwner) return { ok: false, status: 400, error: 'OWN_TREE' };
  if (s.isMember) return { ok: false, status: 409, error: 'ALREADY_MEMBER' };
  if (!s.requesterAdult) return { ok: false, status: 403, error: 'ADULT_REQUIRED' };
  if (s.hasPending) return { ok: false, status: 409, error: 'ALREADY_PENDING' };
  if (s.inCooldown) return { ok: false, status: 429, error: 'JOIN_COOLDOWN' };
  if (s.hourlyCount >= JOIN_HOURLY_LIMIT) return { ok: false, status: 429, error: 'TOO_MANY_REQUESTS' };
  if (s.pendingCount >= JOIN_MAX_PENDING_PER_USER) return { ok: false, status: 429, error: 'TOO_MANY_PENDING' };
  return { ok: true };
}

/**
 * Системное сообщение запросившему о решении (в «Сообщениях», без отправителя: имя владельца не раскрывается).
 * В messages хранится готовый текст, а у пользователя на сервере нет поля языка, поэтому текст на трёх языках
 * одной записью: DE / EN / RU. Без названия дерева, без имён и без текста самого запроса.
 */
export function decisionMessage(accepted) {
  if (accepted) {
    return {
      title: 'Beitrittsanfrage angenommen · Join request accepted · Запрос на присоединение принят',
      body: [
        'Der Eigentümer hat Ihre Beitrittsanfrage angenommen. Der Stammbaum erscheint unter „Freigegebene Stammbäume“ (nur Lesezugriff).',
        'The owner has accepted your join request. The tree appears under “Shared with me” (read-only).',
        'Владелец принял ваш запрос на присоединение. Дерево появится в разделе «Деревья с доступом» (только чтение).'
      ].join('\n\n')
    };
  }
  return {
    title: 'Beitrittsanfrage abgelehnt · Join request declined · Запрос на присоединение отклонён',
    body: [
      'Der Eigentümer hat Ihre Beitrittsanfrage abgelehnt.',
      'The owner has declined your join request.',
      'Владелец отклонил ваш запрос на присоединение.'
    ].join('\n\n')
  };
}

/** Письмо владельцу уходит, только если он его включил и за сутки (включая этот запрос) их не больше 10. */
export function shouldMailOwner({ notifyEnabled, ownerActive, countLast24h }) {
  return Boolean(notifyEnabled && ownerActive && countLast24h <= JOIN_OWNER_MAIL_PER_DAY);
}

/**
 * Изменение настроек приёма запросов. Письма можно включить только при включённом приёме; выключение приёма
 * выключает и письма.
 */
export function applyJoinSettings(current, patch) {
  const merged = { ...current, ...patch };
  if (patch.allowJoinRequests === false && patch.notifyJoinRequests === undefined) merged.notifyJoinRequests = false;
  if (patch.notifyJoinRequests === true && !merged.allowJoinRequests) return { ok: false, error: 'REQUESTS_NOT_ALLOWED' };
  return { ok: true, merged };
}
