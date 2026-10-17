// Разбор ответов сервера для панели кабинета. Только чтение, без записи.

// GET /trees/:id/summary отдаёт { summary: {...} }; своя форма у stats (плоская).
export function pickSummary(body) {
  return body && typeof body === 'object' && body.summary && typeof body.summary === 'object' ? body.summary : null;
}

// Подсказки считаются только из чисел, которые отдал сервер: ничего не выдумывается.
// Без summary подсказок нет (null), а не «всё заполнено».
export function buildTips(summary, stats) {
  if (!summary) return null;
  const tips = [];
  if (summary.people === 0) tips.push({ key: 'cab-tip-people', section: 'persons' });
  if (summary.people > 0 && stats && stats.documents === 0) tips.push({ key: 'cab-tip-docs', section: 'photos' });
  if (summary.people > 0 && summary.sources === 0) tips.push({ key: 'cab-tip-sources', section: 'sources' });
  if (summary.people > 0 && summary.events === 0) tips.push({ key: 'cab-tip-events', section: 'persons' });
  return tips;
}
