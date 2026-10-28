// Форматирование данных тарифов для страницы «Тариф и использование» (решение D76).
// Всё считается вручную, без средств локали браузера: результат одинаков в Node-тестах и в браузере.
// price приходит из pg строкой ('0', '49', '49.00'); лимит null означает «без ограничений», 0 — это 0.

const NBSP = ' ';

// Возможности, названия которых есть в словарях (ключ plan-feat-<имя>). Неизвестные значения из БД пропускаются.
export const KNOWN_FEATURES = ['forum', 'search', 'archive', 'export', 'dna'];

function numberOrNull(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === '') return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

// Целое число с разделителем тысяч по языку; нет значения — «—».
export function formatCount(value, lang) {
  const n = numberOrNull(value);
  if (n === null || n < 0) return '—';
  const sign = lang === 'en' ? ',' : lang === 'de' ? '.' : NBSP;
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sign);
}

// null — тариф бесплатный (подпись «Бесплатно» берёт вызывающий код из словаря); '—' — цена не читается.
export function formatPrice(price, currency, lang) {
  const n = numberOrNull(price);
  if (n === null || n < 0) return '—';
  if (n === 0) return null;
  const decimal = lang === 'en' ? '.' : ',';
  const body = Number.isInteger(n)
    ? formatCount(n, lang)
    : formatCount(Math.trunc(n), lang) + decimal + n.toFixed(2).slice(-2);
  const code = currency ? String(currency).toUpperCase() : 'EUR';
  if (code === 'EUR') return lang === 'en' ? '€' + body : body + NBSP + '€';
  return body + NBSP + code;
}

// Лимит: null — без ограничений (метку подставляет вызывающий код), иначе число.
export function formatLimit(value, lang, unlimitedLabel) {
  const n = numberOrNull(value);
  if (n === null) return unlimitedLabel;
  return formatCount(n, lang);
}

// Список возможностей: только массив известных строк, без повторов, в порядке KNOWN_FEATURES.
export function featureKeys(features) {
  if (!Array.isArray(features)) return [];
  return KNOWN_FEATURES.filter(key => features.includes(key));
}

// Платный ли тариф (цена больше нуля).
export function isPaidPlan(plan) {
  const n = numberOrNull(plan && plan.price);
  return n !== null && n > 0;
}

// Текущий ли это тариф. userPlan — ответ /auth/me (поля plan_name, planId); null — нет активной подписки,
// тогда текущим считается бесплатный тариф, как в карточке профиля.
export function isCurrentPlan(plan, userPlan) {
  if (!plan) return false;
  if (!userPlan) return numberOrNull(plan.price) === 0;
  if (userPlan.planId && plan.id) return userPlan.planId === plan.id;
  return Boolean(userPlan.plan_name) && userPlan.plan_name === plan.name;
}

// Дата окончания: показывается только корректная дата вида ГГГГ-ММ-ДД…; иначе null.
export function formatExpiry(value, lang) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const [, y, mo, d] = m;
  if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31) return null;
  return lang === 'en' ? `${d}/${mo}/${y}` : `${d}.${mo}.${y}`;
}
