// Двухэтапный вход администратора (план 2.3н): настройка кода, проверка кода и
// замок на зону администратора.
//
// Схема «второй шаг поверх входа»: обычный вход (пароль или Google) не
// меняется. Администратор с включённым двухэтапным входом после входа вводит
// код из приложения (или резервный код); сервер выдаёт отдельную куку «код
// введён» на 12 часов, и только с ней открываются /api/admin и
// /api/grandma-ref. Так вход через Google не обходит проверку.
//
// Пока администратор не включил двухэтапный вход, замок его пускает —
// пока на сервере не задано ADMIN_REQUIRE_2FA=true. Тогда без включённого
// кода админка закрыта, а настройка доступна: отдельное решение владельца
// (конфигурация сервера, регламент, раздел 19).

import express from 'express';
import { z } from 'zod';
import { updateUser } from './store.js';
import { isAdminUser } from './admin.js';
import { writeAuditEntry } from './auditLog.js';
import { recordLoginFailure } from './adminActivity.js';
import {
  generateSecret, encryptSecret, decryptSecret, verifyTotp, otpauthUri,
  generateBackupCodes, hashBackupCode, consumeBackupCode, signMfaToken, isMfaTokenValid
} from './totp.js';

const MFA_COOKIE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const codeSchema = z.object({ code: z.string().trim().min(1).max(32) });

export function adminMfaRequired() {
  return process.env.ADMIN_REQUIRE_2FA === 'true';
}

export function createAdminMfa({ cookieName, isProduction }) {
  const mfaCookie = `${cookieName}_mfa`;

  function setMfaCookie(res, user) {
    res.cookie(mfaCookie, signMfaToken(user), {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: MFA_COOKIE_MAX_AGE_MS,
      path: '/'
    });
  }

  /** Замок на зону администратора: после requireUser и requireAdmin. */
  function requireAdminMfa(req, res, next) {
    if (!req.user.totpEnabled) {
      if (adminMfaRequired()) return res.status(403).json({ error: 'ADMIN_2FA_REQUIRED' });
      return next();
    }
    if (isMfaTokenValid(req.cookies?.[mfaCookie], req.user)) return next();
    return res.status(403).json({ error: 'ADMIN_2FA_CODE_REQUIRED' });
  }

  const router = express.Router();

  // Настройка и проверка кода — только для администраторов.
  router.use((req, res, next) => {
    if (!isAdminUser(req.user)) return res.status(403).json({ error: 'ADMIN_ACCESS_REQUIRED' });
    next();
  });

  router.get('/status', (req, res) => {
    res.json({
      enrolled: Boolean(req.user.totpEnabled),
      verified: isMfaTokenValid(req.cookies?.[mfaCookie], req.user),
      required: adminMfaRequired(),
      backupCodesLeft: req.user.totpEnabled ? (req.user.totpBackupHashes || []).length : 0
    });
  });

  // Начало настройки: новый секрет (старый неподтверждённый заменяется).
  router.post('/setup', async (req, res, next) => {
    try {
      if (req.user.totpEnabled) return res.status(409).json({ error: 'ALREADY_ENABLED' });
      const secret = generateSecret();
      await updateUser(req.user.id, { totpSecretEnc: encryptSecret(secret) });
      res.json({ secret, otpauthUri: otpauthUri({ secret, account: req.user.email }) });
    } catch (error) { next(error); }
  });

  // Подтверждение настройки первым кодом; резервные коды показываются один раз.
  router.post('/enable', async (req, res, next) => {
    try {
      const { code } = codeSchema.parse(req.body);
      if (req.user.totpEnabled) return res.status(409).json({ error: 'ALREADY_ENABLED' });
      if (!req.user.totpSecretEnc) return res.status(400).json({ error: 'SETUP_REQUIRED' });
      if (!verifyTotp(decryptSecret(req.user.totpSecretEnc), code)) return res.status(400).json({ error: 'INVALID_CODE' });
      const backupCodes = generateBackupCodes();
      await updateUser(req.user.id, { totpEnabled: true, totpBackupHashes: JSON.stringify(backupCodes.map(hashBackupCode)) });
      await writeAuditEntry({ actorId: req.user.id, action: 'ADMIN_2FA_ENABLED', targetType: 'user', targetId: req.user.id, details: { backupCodes: backupCodes.length } });
      setMfaCookie(res, req.user);
      res.json({ ok: true, backupCodes });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
      next(error);
    }
  });

  // Ввод кода после входа: код из приложения или резервный (одноразовый).
  router.post('/verify', async (req, res, next) => {
    try {
      const { code } = codeSchema.parse(req.body);
      if (!req.user.totpEnabled) return res.status(409).json({ error: 'NOT_ENABLED' });
      if (verifyTotp(decryptSecret(req.user.totpSecretEnc), code)) {
        setMfaCookie(res, req.user);
        return res.json({ ok: true });
      }
      const left = consumeBackupCode(req.user.totpBackupHashes || [], code);
      if (!left) {
        // Неверный код второго шага — неудачный вход администратора (D50).
        recordLoginFailure({ email: req.user.email, userId: req.user.id, ip: req.ip, reason: 'INVALID_2FA_CODE' });
        return res.status(401).json({ error: 'INVALID_CODE' });
      }
      await updateUser(req.user.id, { totpBackupHashes: JSON.stringify(left) });
      await writeAuditEntry({ actorId: req.user.id, action: 'ADMIN_2FA_BACKUP_USED', targetType: 'user', targetId: req.user.id, details: { backupCodesLeft: left.length } });
      setMfaCookie(res, req.user);
      res.json({ ok: true, backupCodesLeft: left.length });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
      next(error);
    }
  });

  return { router, requireAdminMfa, mfaCookie };
}
