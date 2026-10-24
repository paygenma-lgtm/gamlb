// Разбор ответов сервера для панели кабинета. Только чтение, без записи.

// GET /trees/:id/summary отдаёт { summary: {...} }; своя форма у stats (плоская).
export function pickSummary(body) {
  return body && typeof body === 'object' && body.summary && typeof body.summary === 'object' ? body.summary : null;
}

// Подсказка про дату рождения (миграция 033): из GET /profile-prefs берётся только факт «даты нет» (birthDate === null).
// Саму дату клиент не хранит и не показывает. Пока ответа нет, при ошибке (в том числе без миграции) и когда дата
// указана — подсказки нет (null), а не ложная тревога.
export function birthTip(body) {
  const prefs = body && typeof body === 'object' ? body.preferences : null;
  return prefs && prefs.birthDate === null ? { key: 'cab-tip-birth', section: 'privacy' } : null;
}

// Подсказки владельца дерева (null — нет summary) и подсказка про дату рождения (null — не нужна) в один список.
// Без обеих — null; только дата рождения — список из одной подсказки (участнику чужого дерева панель не пустая).
export function mergeTips(ownerTips, birth) {
  if (!ownerTips && !birth) return null;
  return [...(ownerTips || []), ...(birth ? [birth] : [])];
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
