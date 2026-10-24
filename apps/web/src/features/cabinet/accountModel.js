// Вкладка «Учётная запись»: чистые правила без интерфейса (проверяются тестами).

// Тело PATCH /auth/profile: сервер принимает только непустые значения (имя и фамилия от 1, адрес от 3 знаков)
// и «не присланное» оставляет как есть. Пустое поле поэтому не отправляется: раньше пустой адрес
// (у новых пользователей его нет) или пустое имя (аккаунт из Google) давали ответ 400 и сохранение не проходило.
export function buildProfileBody(form) {
  const out = {};
  const put = (key, value, min) => {
    const v = String(value == null ? '' : value).trim();
    if (v.length >= min) out[key] = v;
  };
  const f = form || {};
  put('lastName', f.lastName, 1);
  put('firstName', f.firstName, 1);
  put('patronymic', f.patronymic, 1);
  put('address', f.address, 3);
  return out;
}

// Значения формы из пользователя; «Отменить» возвращает именно их.
export function formFromUser(user) {
  const u = user || {};
  return { lastName: u.lastName || '', firstName: u.firstName || '', patronymic: u.patronymic || '', address: u.address || '' };
}

// Смена пароля кодом на почту имеет смысл только у аккаунта с паролем (сервер для аккаунта без пароля, то есть только
// с входом через Google, молча не шлёт письмо). Признак hasPassword отдаёт /api/auth/me; если его нет (прежний ответ),
// блок остаётся доступным, как раньше.
export const canChangePassword = (user) => !user || user.hasPassword !== false;

// Длина нового пароля как на сервере (reset-password: 8–128). Требование WORK_PLAN 2.5н (не короче 12) не реализовано.
export const validNewPassword = (password) => typeof password === 'string' && password.length >= 8 && password.length <= 128;

// Ошибки forgot-password и reset-password: неверный или просроченный код сервер отдаёт как INVALID_OR_EXPIRED_CODE.
// Слишком частые запросы кода на почту (лимит сервера, ответ 429) — отдельное понятное сообщение.
export function passwordErrorKey(code) {
  if (code === 'TOO_MANY_EMAIL_REQUESTS') return 'cab-acc-pw-many';
  return code === 'INVALID_OR_EXPIRED_CODE' || code === 'INVALID_INPUT' ? 'cab-acc-pw-bad' : null;
}

// Смена e-mail: форма проверяет адрес до запроса (сервер проверит заново), а коды ошибок сервера сводятся к понятным ключам.
export const validEmailInput = (value) => {
  const v = String(value == null ? '' : value).trim();
  return v.length <= 254 && /^\S+@\S+\.\S+$/.test(v);
};

const EMAIL_ERRORS = {
  INVALID_PASSWORD: 'cab-acc-em-pass-bad',
  EMAIL_ALREADY_EXISTS: 'cab-acc-em-taken',
  SAME_EMAIL: 'cab-acc-em-same',
  ADMIN_EMAIL_LOCKED: 'cab-acc-em-admin',
  PASSWORD_NOT_SET: 'cab-acc-pw-google',
  TOO_MANY_EMAIL_REQUESTS: 'cab-acc-pw-many',
  TOO_MANY_ATTEMPTS: 'cab-acc-pw-many',
  INVALID_OR_EXPIRED_CODE: 'cab-acc-pw-bad'
};
// step: 'form' (адрес и пароль) или 'code' (ввод кода): INVALID_INPUT на первом шаге — это адрес, на втором — код.
export function emailErrorKey(code, step) {
  if (code === 'INVALID_INPUT') return step === 'code' ? 'cab-acc-pw-bad' : 'cab-acc-em-invalid';
  return EMAIL_ERRORS[code] || null;
}