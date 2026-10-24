// Страница «Конфиденциальность» кабинета: чистые правила без интерфейса (проверяются тестами).

// Подстраницы внутри одного пункта кабинета «Конфиденциальность» — как на образце MyHeritage
// (решение владельца 18.10.2026). Гостевой доступ (D13) и распознавание лиц не показываются.
export const PRIVACY_PAGES = ['personal', 'dna', 'cookie', 'tree-access', 'tree-content'];

// Дерево видно в поиске и в совпадениях персон между деревьями, только если visibility = 'public'.
// Значения private и tree_members на сайте равнозначны: читают такое дерево только участники.
export const isInSearch = (visibility) => visibility === 'public';

// Что записать при переключении «дерево в поиске». null — менять нечего; tree_members при
// выключении не перезаписывается в private (это разные значения для радио «Доступ к дереву»).
export function nextVisibility(checked, current) {
  if (checked) return current === 'public' ? null : 'public';
  return current === 'public' ? 'private' : null;
}

// Коды ошибок API личных предпочтений → ключ подписи (PATCH /profile-prefs, миграция 033).
export const PREF_ERROR_KEYS = {
  BIRTH_DATE_REQUIRED: 'cab-priv-err-birth',
  UNDERAGE_PROFILE: 'cab-priv-err-underage',
  INVALID_BIRTH_DATE: 'cab-priv-err-date',
  PROFILE_NOT_PUBLIC: 'cab-priv-err-public',
  COMMENTS_NOT_ALLOWED: 'cab-priv-err-comments'
};

// Коды ошибок API запросов на присоединение (миграция 034) → ключ подписи.
export const JOIN_ERROR_KEYS = {
  OWN_TREE: 'mem-join-err-own',
  ALREADY_MEMBER: 'mem-join-err-member',
  ADULT_REQUIRED: 'mem-join-err-adult',
  ALREADY_PENDING: 'mem-join-err-pending',
  JOIN_COOLDOWN: 'mem-join-err-cooldown',
  TOO_MANY_REQUESTS: 'mem-err-many',
  TOO_MANY_PENDING: 'mem-join-err-toomany',
  INVALID_MESSAGE: 'mem-join-err-message',
  TREE_NOT_FOUND: 'mem-join-err-gone'
};

// Настройки приёма запросов: письма доступны только при включённом приёме; выключение приёма выключает письма.
export function nextJoinSettings(settings, change) {
  const next = { ...settings, ...change };
  if (change.allowJoinRequests === false) next.notifyJoinRequests = false;
  return next;
}

const PREF_FIELDS = ['profilePublic', 'showRealName', 'displayName', 'showAgeRange', 'birthDate', 'allowComments', 'notifyComments'];

// Состояние формы → тело PATCH: уходят только изменённые поля (сервер проверяет предпосылки только для
// включаемого). Зависимые настройки при выключении главной сбрасываются: комментарии — без публичного
// профиля, письма — без комментариев, возраст — без даты рождения.
export function nextPreferences(prefs, change) {
  const next = { ...prefs, ...change };
  if (change.profilePublic === false) { next.allowComments = false; next.notifyComments = false; }
  if (change.allowComments === false) next.notifyComments = false;
  if (!next.birthDate) next.showAgeRange = false;
  return next;
}

export function preferencesPatch(loaded, form) {
  const patch = {};
  for (const key of PREF_FIELDS) {
    const a = loaded[key] === '' ? null : loaded[key];
    const b = form[key] === '' ? null : form[key];
    if (a !== b) patch[key] = b;
  }
  return patch;
}

// Перечень cookie и записей браузера составлен по коду (тест сверяет каждую с исходниками).
// Текст страницы и расхождение с политикой конфиденциальности (legal/datenschutz.html описывает
// только gamlb_session и gamlb_csrf) требуют проверки юристом. needle — строка, по которой имя
// ищется в исходниках, если оно собирается из частей.
export const COOKIE_ITEMS = [
  { name: 'gamlb_session', kind: 'cookie', purposeKey: 'cab-ck-session' },
  { name: 'gamlb_csrf', kind: 'cookie', purposeKey: 'cab-ck-csrf' },
  { name: 'gamlb_session_mfa', needle: '_mfa', kind: 'cookie', purposeKey: 'cab-ck-mfa' },
  { name: 'gamlb_lang', kind: 'local', purposeKey: 'cab-ck-lang' },
  { name: 'gamlb_last_tree_id', kind: 'local', purposeKey: 'cab-ck-lasttree' },
  { name: 'gamlb_tree_settings', kind: 'local', purposeKey: 'cab-ck-treesettings' },
  { name: 'gamlb_tree_display_v1', needle: 'gamlb_tree_display_v', kind: 'local', purposeKey: 'cab-ck-display' },
  { name: 'gamlb_had_session', kind: 'local', purposeKey: 'cab-ck-hadsession' },
  { name: 'gamlb_last_activity', kind: 'local', purposeKey: 'cab-ck-activity' },
  { name: 'gamlb_admin_seen_at', kind: 'local', purposeKey: 'cab-ck-adminseen' },
  { name: 'gamlb_tree_view_v1', kind: 'session', purposeKey: 'cab-ck-treeview' }
];
