// Надписи «Журнала действий» (вкладка «Действия администраторов»): код действия,
// цель, названия полей и значения — на языке сайта. Незнакомое показывается как есть:
// в базе могут лежать записи с кодами, которых нет в этом списке.

// Все коды, которые пишет сервер (writeAuditEntry в apps/api/src).
export const AUDIT_ACTIONS = [
  'USER_UPDATED', 'SESSIONS_REVOKED', 'ADMIN_2FA_ENABLED', 'ADMIN_2FA_BACKUP_USED', 'TREE_VISIBILITY_UPDATED',
  'MODERATION_REPORT_UPDATED', 'ADMIN_SETTING_UPDATED', 'SYSTEM_MESSAGE_SENT', 'LOGIN_RECORDS_PURGED',
  'GM_IMPORT_LOADED', 'GM_IMPORT_SOFT_DELETED', 'GM_IMPORT_RESTORED', 'grandma_ref.person.soft_delete',
  'grandma_ref.person.restore', 'ADMIN_FILE_UPLOADED', 'ADMIN_FILE_DOWNLOADED', 'ADMIN_FILE_HIDDEN',
  'ADMIN_FILE_RESTORED', 'SOURCE_RECORDS_SAVED', 'JOURNAL_PURGED'
];

// Вкладки журнала: значение цели и поля journal у записи об очистке (D59).
const JOURNAL_TABS = { audit: 'journal.audit', changes: 'journal.changes' };

const SETTING_TITLES = { admin_ip_allowlist: 'settings.ipTitle', search_tree_persons: 'settings.searchTitle' };
const USER_STATUS = { active: 'users.statusActive', blocked: 'users.statusBlocked' };

// Перевод по ключу; нет перевода — запасной текст (t без перевода возвращает сам ключ).
const known = (t, key, fallback) => { const text = t(key); return text === key ? fallback : text; };

export const auditTitle = ({ t }, action) => known(t, `journal.act.${action}`, action);

export const auditField = ({ t }, key) => known(t, `journal.field.${key}`, key);

export function auditSubject({ t }, item) {
  const type = item.targetType ? known(t, `journal.target.${item.targetType}`, item.targetType) : '';
  let name = item.targetName || '';
  if (!name && item.targetType === 'admin_setting' && SETTING_TITLES[item.targetId]) name = t(SETTING_TITLES[item.targetId]);
  if (!name && item.targetType === 'journal' && JOURNAL_TABS[item.targetId]) name = t(JOURNAL_TABS[item.targetId]);
  if (!name && item.targetId === 'ALL') name = t('journal.allUsers');
  if (!name && item.targetId) name = item.targetId;
  return [type, name].filter(Boolean).join(': ');
}

// Записи страницы журнала по дням (дата браузера, не UTC); порядок записей сохраняется.
const dayKey = (value) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function groupByDay(entries) {
  const groups = [];
  for (const item of entries) {
    const key = dayKey(item.createdAt);
    if (groups.at(-1)?.key === key) groups.at(-1).items.push(item);
    else groups.push({ key, items: [item] });
  }
  return groups;
}

// Строка ленты «Мониторинг безопасности» на дашборде: «кто — действие» и цель.
export function auditFeedLine(text, item) {
  const who = item.actorName || item.actorEmail || item.actorId || text.t('common.system');
  return { title: `${who} — ${auditTitle(text, item.action)}`, note: auditSubject(text, item) };
}

const empty = (value) => value === null || value === undefined || value === '';

export function auditValue({ t, bytes, dateTime }, action, key, value) {
  if (empty(value)) return '—';
  if (key === 'journal' && JOURNAL_TABS[value]) return t(JOURNAL_TABS[value]);
  if (key === 'olderThan' && typeof value === 'string') return dateTime(value);
  if (typeof value === 'boolean') return t(value ? 'journal.on' : 'journal.off');
  if (Array.isArray(value)) return value.length ? value.map(String).join(', ') : '—';
  if (key === 'size' && typeof value === 'number') return bytes(value);
  if (key === 'email' && value === 'ALL') return t('journal.allUsers');
  if (key === 'role') return known(t, `journal.role.${value}`, String(value));
  if (key === 'visibility') return known(t, `visibility.${value}`, String(value));
  if (key === 'status' && action === 'MODERATION_REPORT_UPDATED') return known(t, `report.${value}`, String(value));
  if (key === 'status' && USER_STATUS[value]) return t(USER_STATUS[value]);
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
