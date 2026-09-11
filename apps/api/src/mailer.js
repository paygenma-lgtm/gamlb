import nodemailer from 'nodemailer';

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
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
  }
  return transporter;
}

// Отправляет письмо. Если SMTP не настроен (SMTP_HOST/SMTP_USER/SMTP_PASS
// отсутствуют в .env), не падает и не притворяется, что письмо ушло —
// явно пишет содержимое в лог сервера, чтобы код/ссылку можно было
// увидеть и протестировать флоу до подключения реального почтового сервера.
export async function sendMail({ to, subject, text, html }) {
  if (!isConfigured()) {
    if (!warnedMissingConfig) {
      console.warn('[mailer] SMTP_HOST/SMTP_USER/SMTP_PASS не заданы в .env — письма не отправляются, только логируются.');
      warnedMissingConfig = true;
    }
    console.log(`[mailer] (не отправлено, SMTP не настроен) → ${to} | ${subject}\n${text}`);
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

export async function sendPasswordResetEmail(email, code) {
  return sendMail({
    to: email,
    subject: 'GAMLB — Passwort zurücksetzen',
    text: `Ihr Code zum Zurücksetzen des Passworts: ${code}\n\nDer Code ist 30 Minuten gültig.\n\nЕсли вы не запрашивали сброс пароля — просто проигнорируйте это письмо, ваш пароль останется прежним.`
  });
}
