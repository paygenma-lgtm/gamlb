// Разбор ответов сервера для панели кабинета. Только чтение, без записи.

// GET /trees/:id/summary отдаёт { summary: {...} }; своя форма у stats (плоская).
export function pickSummary(body) {
  return body && typeof body === 'object' && body.summary && typeof body.summary === 'object' ? body.summary : null;
}
