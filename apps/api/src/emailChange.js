// Смена адреса электронной почты: чистые правила без обращения к базе (проверяются тестами).

export const EMAIL_CHANGE_TTL_MINUTES = 30;
// Неверных кодов на один запрос: код из 6 цифр иначе перебирается; после этого числа запрос закрывается.
export const EMAIL_CHANGE_MAX_ATTEMPTS = 5;

// Адрес в нижнем регистре без пробелов; null, если пусто или длиннее 254 знаков.
export function normalizeNewEmail(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  return v.length > 0 && v.length <= 254 ? v : null;
}

export function isSameEmail(current, next) {
  const a = normalizeNewEmail(current);
  return a !== null && a === normalizeNewEmail(next);
}

// Можно ли вообще начинать смену. Нужен пароль (у аккаунта только с входом через Google его нет). Права
// администратора, выданные только адресом из ADMIN_EMAIL (роли admin нет), после смены пропали бы,
// поэтому такому пользователю смена закрыта.
export function canStartEmailChange(user, adminEmail) {
  if (!user || !user.passwordHash) return { ok: false, status: 400, error: 'PASSWORD_NOT_SET' };
  const email = normalizeNewEmail(user.email);
  const admin = normalizeNewEmail(adminEmail);
  if (admin && email === admin && user.role !== 'admin') return { ok: false, status: 403, error: 'ADMIN_EMAIL_LOCKED' };
  return { ok: true };
}

// Адрес для письма-уведомления: не показываем целиком.
export function maskEmail(email) {
  const [local, domain] = String(email == null ? '' : email).split('@');
  if (!domain || !local) return '***';
  return local.slice(0, 1) + '***@' + domain;
}
