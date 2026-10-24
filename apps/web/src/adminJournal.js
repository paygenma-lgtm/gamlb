// Надписи «Журнала действий» (вкладка «Действия администраторов»): код действия,
// цель, названия полей и значения — на языке сайта. Незнакомое показывается как есть:
// в базе могут лежать записи с кодами, которых нет в этом списке.

// Все коды, которые пишет сервер (writeAuditEntry в apps/api/src).
export const AUDIT_ACTIONS = [
  'USER_UPDATED', 'SESSIONS_REVOKED', 'ADMIN_2FA_ENABLED', 'ADMIN_2FA_BACKUP_USED', 'TREE_VISIBILITY_UPDATED',
  'MODERATION_REPORT_UPDATED', 'ADMIN_SETTING_UPDATED', 'SYSTEM_MESSAGE_SENT', 'LOGIN_RECORDS_PURGED',
  'GM_IMPORT_LOADED', 'GM_IMPORT_SOFT_DELETED', 'GM_IMPORT_RESTORED', 'GM_IMPORT_DELETED', 'grandma_ref.person.soft_delete',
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

export function groupByDay(entries, field = 'createdAt') {
  const groups = [];
  for (const item of entries) {
    const key = dayKey(item[field]);
    if (groups.at(-1)?.key === key) groups.at(-1).items.push(item);
    else groups.push({ key, items: [item] });
  }
  return groups;
}

// Подпись дня в «Последних входах»: успешные входы и, если были, неудачи (по текущей странице).
export function loginDayLabel({ t, number }, items) {
  const failed = items.filter(item => item.kind !== 'ok').length;
  const ok = number(items.length - failed);
  return failed ? t('ip.dayCountFailed', { ok, failed: number(failed) }) : t('ip.dayCount', { ok });
}

// Строка ленты «Мониторинг безопасности» на дашборде: «кто — действие» и цель.
export function auditFeedLine(text, item) {
  const who = item.actorName || item.actorEmail || item.actorId || text.t('common.system');
  return { title: `${who} — ${auditTitle(text, item.action)}`, note: auditSubject(text, item) };
}

const empty = (value) => value === null || value === undefined || value === '';

// Счётчики — с разделителями разрядов (1 688 018). Номера, годы и строки таблицы — как есть.
const COUNTERS = new Set(['people', 'families', 'sources', 'events', 'notes', 'citations', 'living', 'skippedPeople', 'skippedFamilies',
  'addedPeople', 'updatedPeople', 'unchangedPeople', 'addedFamilies', 'updatedFamilies', 'unchangedFamilies',
  'records', 'inserted', 'skipped', 'recipients', 'removed', 'loginEvents', 'loginFailures', 'backupCodes', 'backupCodesLeft']);

export function auditValue({ t, bytes, dateTime, number }, action, key, value) {
  if (empty(value)) return '—';
  if (COUNTERS.has(key) && typeof value === 'number') return number(value);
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

export function showValue(value) {
  if (empty(value)) return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

// Строки «поле: было → стало». Создание (было нет) показывает заполненные поля,
// удаление (стало нет) — прежние; правка — только изменившиеся.
export function diffLines(before, after, show = (_key, value) => showValue(value)) {
  const was = before && typeof before === 'object' ? before : null;
  const now = after && typeof after === 'object' ? after : null;
  const keys = [...new Set([...Object.keys(was || {}), ...Object.keys(now || {})])];
  const lines = [];
  for (const key of keys) {
    const a = was ? was[key] : undefined;
    const b = now ? now[key] : undefined;
    if (was && now) {
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      lines.push({ key, hasBefore: true, hasAfter: true, before: show(key, a), after: show(key, b) });
    } else if (now) {
      if (empty(b)) continue;
      lines.push({ key, hasBefore: false, hasAfter: true, after: show(key, b) });
    } else if (was) {
      if (empty(a)) continue;
      lines.push({ key, hasBefore: true, hasAfter: false, before: show(key, a) });
    }
  }
  return lines;
}

// Главные поля строки таблицы по действию: порядок ключей в jsonb не сохраняется,
// поэтому он задан явно. Прочие поля идут следом и прячутся под «ещё N».
const PRIMARY = {
  GM_IMPORT_LOADED: ['people', 'families', 'fileName'],
  GM_IMPORT_SOFT_DELETED: ['people', 'families'],
  GM_IMPORT_RESTORED: ['people', 'families'],
  GM_IMPORT_DELETED: ['people', 'families', 'fileName'],
  ADMIN_FILE_UPLOADED: ['fileName', 'size'],
  SOURCE_RECORDS_SAVED: ['records', 'inserted', 'skipped'],
  SYSTEM_MESSAGE_SENT: ['title', 'recipients', 'email'],
  LOGIN_RECORDS_PURGED: ['loginEvents', 'loginFailures', 'olderThanDays'],
  JOURNAL_PURGED: ['removed', 'journal', 'olderThan']
};
export const JOURNAL_SHOWN = 3;

const personName = (snapshot) => (snapshot ? [snapshot.givenName, snapshot.surname].filter(Boolean).join(' ') : '');

/** Строка таблицы журнала: кто, действие, объект и поля «было → стало» (первые три видны). */
export function journalRow(text, kind, item) {
  const { t } = text;
  const audit = kind === 'audit';
  const who = item.actorName || item.actorEmail || item.actorId || t('common.system');
  let action;
  let object;
  let lines;
  if (audit) {
    action = auditTitle(text, item.action);
    object = auditSubject(text, item);
    const details = item.details && typeof item.details === 'object' ? item.details : {};
    const show = (key, value) => auditValue(text, item.action, key, value);
    // Записи, сделанные до появления «было → стало», хранят только новые значения.
    lines = 'before' in details || 'after' in details ? diffLines(details.before, details.after, show) : diffLines(null, details, show);
  } else {
    action = t('journal.changeTitle', { action: t(`journal.${item.action}`), entity: t(`journal.of.${item.entityType}`) });
    const name = item.entityType === 'person' ? personName(item.after) || personName(item.before) : '';
    object = [item.treeName, name || item.entityId].filter(Boolean).join(' · ');
    lines = diffLines(item.before, item.after);
  }
  const order = PRIMARY[item.action] || [];
  const rank = (key) => { const at = order.indexOf(key); return at < 0 ? order.length : at; };
  lines = lines
    .map((line, index) => ({ ...line, index, label: audit ? auditField(text, line.key) : line.key }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.index - b.index);
  return { who, action, object, lines, shown: lines.slice(0, JOURNAL_SHOWN), more: Math.max(0, lines.length - JOURNAL_SHOWN) };
}
