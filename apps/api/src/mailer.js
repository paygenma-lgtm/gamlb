import nodemailer from 'nodemailer';
import { maskEmail } from './emailChange.js';

let transporter;
let warnedMissingConfig = false;

function isConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!transporter && isConfigured()) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // Без своих таймаутов зависший почтовый сервер держал запрос до двух минут,
      // а nginx отвечал клиенту 504 на 60-й секунде. Недоступный или молчащий сервер
      // теперь даёт отказ за 10–20 секунд; полную сумму за все команды SMTP это не ограничивает.
      connectionTimeout: 10 * 1000,
      greetingTimeout: 10 * 1000,
      socketTimeout: 20 * 1000
    });
  }
  return transporter;
}

// Отправляет письмо. Если SMTP не настроен (SMTP_HOST/SMTP_USER/SMTP_PASS
// отсутствуют в .env), не падает и не притворяется, что письмо ушло —
// явно пишет в лог сервера факт неотправки; содержимое письма (код/ссылка) —
// только при LOG_AUTH_CODES=true, чтобы протестировать флоу на тестовой копии.
export async function sendMail({ to, subject, text, html }) {
  if (!isConfigured()) {
    if (!warnedMissingConfig) {
      console.warn('[mailer] SMTP_HOST/SMTP_USER/SMTP_PASS не заданы в .env — письма не отправляются (тело письма пишется в лог только при LOG_AUTH_CODES=true).');
      warnedMissingConfig = true;
    }
    // Тело письма содержит коды подтверждения и сброса пароля: в лог оно идёт только
    // при явном LOG_AUTH_CODES=true (тестовая копия). Иначе — только факт неотправки.
    if (process.env.LOG_AUTH_CODES === 'true') {
      console.log(`[mailer] (не отправлено, SMTP не настроен) → ${to} | ${subject}\n${text}`);
    } else {
      console.log(`[mailer] (не отправлено, SMTP не настроен) | ${subject}`);
    }
    return { delivered: false };
  }
  await getTransporter().sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
    html: html || undefined
  });
  return { delivered: true };
}

export async function sendVerificationEmail(email, code) {
  return sendMail({
    to: email,
    subject: 'GAMLB — Bestätigen Sie Ihre E-Mail-Adresse',
    text: `Ihr Bestätigungscode: ${code}\n\nDer Code ist 30 Minuten gültig.\n\nЕсли вы не регистрировались на GAMLB — просто проигнорируйте это письмо.`
  });
}

// Смена адреса: код уходит на НОВЫЙ адрес.
export async function sendEmailChangeCodeEmail(newEmail, code) {
  return sendMail({
    to: newEmail,
    subject: 'GAMLB — Neue E-Mail-Adresse bestätigen',
    text: `Ihr Code zur Bestätigung der neuen E-Mail-Adresse: ${code}\n\nDer Code ist 30 Minuten gültig.\n\nЕсли вы не запрашивали смену адреса — просто проигнорируйте это письмо, адрес аккаунта не изменится.`
  });
}

// Смена адреса: уведомление на СТАРЫЙ адрес. kind: 'requested' — запрошена смена, 'changed' — адрес изменён.
// Новый адрес в письме скрыт (a***@example.de): если смену затеял не владелец почты, он узнает о попытке.
export async function sendEmailChangeNoticeEmail(oldEmail, { kind, newEmail }) {
  const masked = maskEmail(newEmail);
  const requested = kind === 'requested';
  return sendMail({
    to: oldEmail,
    subject: requested ? 'GAMLB — Änderung Ihrer E-Mail-Adresse angefordert' : 'GAMLB — Ihre E-Mail-Adresse wurde geändert',
    text: requested
      ? `Für Ihr Konto wurde die Änderung der E-Mail-Adresse auf ${masked} angefordert.\n\nЕсли это были не вы — смените пароль на GAMLB: пока код с нового адреса не введён, адрес вашего аккаунта остаётся прежним.`
      : `Die E-Mail-Adresse Ihres Kontos wurde auf ${masked} geändert.\n\nЕсли это были не вы — срочно свяжитесь с поддержкой GAMLB и смените пароль. Все другие сессии на устройствах завершены.`
  });
}

// Новый комментарий к профилю. В письме нет ни текста комментария, ни имени автора: при пустом SMTP тело письма
// попадает в лог сервера, а имя автора может быть скрыто его настройкой.
export async function sendProfileCommentEmail(email) {
  return sendMail({
    to: email,
    subject: 'GAMLB — Neuer Kommentar zu Ihrem Profil',
    text: 'Zu Ihrem Profil auf GAMLB gibt es einen neuen Kommentar.\n\nОткройте GAMLB → «Конфиденциальность» → «Личные предпочтения» → «Мой профиль», чтобы прочитать его. Уведомления можно отключить в тех же настройках.'
  });
}

// Новый запрос на присоединение к дереву. Без имени запросившего и без текста его сообщения: при пустом SMTP
// тело письма попадает в лог сервера.
export async function sendJoinRequestEmail(email) {
  return sendMail({
    to: email,
    subject: 'GAMLB — Neue Beitrittsanfrage zu Ihrem Stammbaum',
    text: 'Zu Ihrem Stammbaum auf GAMLB gibt es eine neue Beitrittsanfrage.\n\nОткройте GAMLB → «Конфиденциальность» → «Доступ к дереву», чтобы принять или отклонить запрос. Уведомления можно отключить в тех же настройках.'
  });
}

export async function sendPasswordResetEmail(email, code) {
  return sendMail({
    to: email,
    subject: 'GAMLB — Passwort zurücksetzen',
    text: `Ihr Code zum Zurücksetzen des Passworts: ${code}\n\nDer Code ist 30 Minuten gültig.\n\nЕсли вы не запрашивали сброс пароля — просто проигнорируйте это письмо, ваш пароль останется прежним.`
  });
}
