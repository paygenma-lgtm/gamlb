// Ограничители тяжёлых маршрутов (решение владельца 05.11.2026, пакет 2).
//
// Зачем. Экспорт, импорт, OCR, дубли, сравнения ДНК и другие тяжёлые маршруты не имели ограничений:
// один аккаунт мог занять пул БД (10 соединений) и процессор. Регистрация бесплатная, поэтому
// кроме частоты по пользователю нужен общий потолок одновременных запросов: десять аккаунтов
// не должны занять пул вместе.
//
// Как устроено.
//  1) счётчик по req.user.id в окне (express-rate-limit): N+1-й запрос — 429;
//  2) число одновременных запросов: на пользователя (perUser) и на весь сервер (global); слот
//     освобождается и при ответе, и при ошибке обработчика, и при обрыве соединения клиентом.
// Отказ — всегда JSON { error: 'TOO_MANY_REQUESTS', retryAfterSeconds }, как у authLimits.js.
// Ограничитель одновременности стоит РАНЬШЕ счётчика: отказ «занято» не расходует квоту окна.
//
// Подключение: router.get(путь, ...heavy.имя, обработчик). Ограничители создаются один раз при
// загрузке модуля (не внутри обработчика) и стоят после requireUser (все роутеры закрыты входом)
// и до разбора загрузки файла (multer), чтобы отказанный запрос не писал файл на диск.
// Хранилище счётчиков — память одного процесса api (WORK_PLAN, М3).

import rateLimit from 'express-rate-limit';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// Значения оценены по коду, замеров нагрузки нет (docs/state/fix-api-rate-limits.md).
// perUser — одновременных запросов на пользователя; global — одновременных на весь сервер.
export const HEAVY_LIMITS = {
  search: { windowMs: MINUTE, limit: 30 },
  searchCounts: { windowMs: MINUTE, limit: 60 },
  duplicates: { windowMs: 10 * MINUTE, limit: 6, perUser: 1, global: 1 },
  treeMatches: { windowMs: HOUR, limit: 10, perUser: 1, global: 1 },
  consistency: { windowMs: 10 * MINUTE, limit: 20 },
  stats: { windowMs: MINUTE, limit: 30 },
  kinship: { windowMs: MINUTE, limit: 60 },
  ydna: { windowMs: MINUTE, limit: 30 },
  exportGedcom: { windowMs: 10 * MINUTE, limit: 10 },
  backup: { windowMs: HOUR, limit: 5, perUser: 1, global: 2 },
  importGedcom: { windowMs: HOUR, limit: 5, perUser: 1, global: 2 },
  dnaFile: { windowMs: HOUR, limit: 10, perUser: 1 },
  dnaAction: { windowMs: HOUR, limit: 20, perUser: 1 },
  ocr: { windowMs: HOUR, limit: 10, perUser: 1, global: 2 },
  documentUpload: { windowMs: HOUR, limit: 120 }
};

// Через сколько секунд повторить, если заняты слоты одновременности.
const BUSY_RETRY_SECONDS = 30;

function tooMany(req, res) {
  const resetTime = req.rateLimit && req.rateLimit.resetTime ? new Date(req.rateLimit.resetTime).getTime() : 0;
  const retryAfterSeconds = resetTime > Date.now() ? Math.ceil((resetTime - Date.now()) / 1000) : 60;
  res.status(429).json({ error: 'TOO_MANY_REQUESTS', retryAfterSeconds });
}

function windowLimiter(spec) {
  return rateLimit({
    windowMs: spec.windowMs,
    limit: spec.limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: tooMany,
    keyGenerator: (req) => String(req.user.id)
  });
}

function concurrencyGuard(spec) {
  const perUser = new Map();
  let total = 0;
  return (req, res, next) => {
    const id = String(req.user.id);
    const mine = perUser.get(id) || 0;
    if ((spec.perUser && mine >= spec.perUser) || (spec.global && total >= spec.global)) {
      res.set('Retry-After', String(BUSY_RETRY_SECONDS));
      return res.status(429).json({ error: 'TOO_MANY_REQUESTS', retryAfterSeconds: BUSY_RETRY_SECONDS });
    }
    perUser.set(id, mine + 1);
    total += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      total -= 1;
      const left = (perUser.get(id) || 1) - 1;
      if (left > 0) perUser.set(id, left); else perUser.delete(id);
    };
    // finish — ответ отправлен (в том числе 429 и 500); close — соединение закрыто (в том числе обрыв клиентом).
    res.on('finish', release);
    res.on('close', release);
    return next();
  };
}

// Без входа ограничитель не может определить пользователя: 401, а не 500.
function requireUserId(req, res, next) {
  if (!req.user || req.user.id === undefined || req.user.id === null) return res.status(401).json({ error: 'UNAUTHENTICATED' });
  return next();
}

export function createHeavyLimiters(config = HEAVY_LIMITS) {
  const result = {};
  for (const [name, spec] of Object.entries(config)) {
    const chain = [requireUserId];
    if (spec.perUser || spec.global) chain.push(concurrencyGuard(spec));
    chain.push(windowLimiter(spec));
    result[name] = chain;
  }
  return result;
}

export const heavy = createHeavyLimiters();
