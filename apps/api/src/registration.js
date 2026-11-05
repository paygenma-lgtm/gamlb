// Регистрация аккаунта с паролем.
//
// Правило: человек, который хочет зарегистрироваться, не должен упираться в
// сбой, которого он не вызывал. Отсюда решения:
//   1. Если письмо с кодом не ушло, аккаунт остаётся, а ответ говорит об этом
//      (emailSent: false) — клиент предлагает «Отправить код повторно», а не
//      «Fehler: 500».
//   2. Один адрес почты — один аккаунт (решение владельца 29.10.2026). Повторная
//      регистрация любого существующего адреса, подтверждённого или нет, отвечает
//      «уже зарегистрирован» (409) и ничего не меняет: ни пароль, ни имя, ни код.
//      Иначе тот, кто знает чужой адрес, зарегистрировал бы его со своим паролем,
//      а настоящий владелец потом подтвердил бы такой аккаунт своим кодом.
//      Человеку, у которого письмо не дошло, остаются «Войти» (экран кода с
//      автоматической отправкой) и «Забыли пароль» (код с почты подтверждает
//      и почту, и новый пароль).
//   3. Гонка двух одновременных регистраций одного адреса (нарушение
//      уникальности, код 23505) — тоже «адрес занят», а не 500.
//
// Зависимости передаются снаружи: так логику можно проверить тестом без БД и почты.

export const EMAIL_SEND_FAILED = 'EMAIL_SEND_FAILED';

// Ошибка отправки кода: 502, чтобы общий обработчик ответил понятным кодом.
export function emailSendFailed() {
  return Object.assign(new Error(EMAIL_SEND_FAILED), { status: 502 });
}

// Почтовый модуль при ненастроенном SMTP не бросает ошибку, а возвращает
// delivered: false. Для человека это «письмо не ушло». Исключение — тестовая копия
// с LOG_AUTH_CODES=true: код там читают в журнале.
export function ensureDelivered(result, logCodes) {
  if (result && result.delivered === false && !logCodes) throw emailSendFailed();
}

// Выдача кода подтверждения почты. Порядок важен: сначала письмо, потом запись хеша.
// Если письмо не ушло, прежний хеш и срок остаются в базе: код, который человек уже
// получил, продолжает работать (раньше хеш недошедшего кода затирал рабочий).
// Хеш считается до отправки (bcrypt не удлиняет промежуток между письмом и записью),
// срок 30 минут отсчитывается от записи, а не от начала отправки.
// В журнал уходит только код ошибки: в тексте ошибки почтового сервера может быть адрес.
export async function issueVerificationCode(user, deps) {
  const code = deps.generateCode();
  const codeHash = await deps.hashCode(code);
  try {
    ensureDelivered(await deps.sendEmail(user.email, code), deps.logCodes);
  } catch (error) {
    console.error('[auth] письмо с кодом подтверждения не отправлено:', (error && (error.code || error.name)) || 'ошибка');
    throw emailSendFailed();
  }
  await deps.updateUser(user.id, {
    emailVerifyCodeHash: codeHash,
    emailVerifyExpires: new Date(deps.now() + deps.ttlMs)
  });
}

async function sendCode(deps, user) {
  try {
    await deps.issueEmailVerification(user);
    return true;
  } catch (error) {
    if (error && error.status === 502) return false;
    throw error;
  }
}

export async function registerAccount(data, deps) {
  const email = data.email.toLowerCase();
  const existing = await deps.findUserByEmail(email);

  // Адрес занят — подтверждённый или нет, с паролем или через Google.
  if (existing) return { status: 409, body: { error: 'EMAIL_ALREADY_EXISTS' } };

  const displayName = [data.lastName, data.firstName].filter(Boolean).join(' ');
  let user;
  try {
    user = await deps.createUser({
      name: displayName,
      lastName: data.lastName,
      firstName: data.firstName,
      address: data.address || null,
      email,
      passwordHash: await deps.hashPassword(data.password),
      provider: 'password',
      avatar: null,
      emailVerified: false
    });
  } catch (error) {
    if (error && error.code === '23505') return { status: 409, body: { error: 'EMAIL_ALREADY_EXISTS' } };
    throw error;
  }

  const plan = await deps.assignFreePlan(user);
  // Сессию не выдаём, пока почта не подтверждена.
  const emailSent = await sendCode(deps, user);
  return {
    status: 201,
    body: { verificationRequired: true, email: user.email, emailSent, plan: plan || null }
  };
}
