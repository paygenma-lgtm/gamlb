// Текст ошибки импорта GEDCOM. Отказ из-за цикла предков и из-за лимита тарифа
// объясняется словами: человек должен понять, что исправлять или что упёрлось.
export function gedcomImportError(t, error, emptyFile) {
  if (emptyFile) return t('imp-empty-file');
  const code = (error.body && error.body.error) || error.message;
  if (code === 'RELATIONSHIP_CYCLE') return t('imp-cycle');
  if (code === 'PLAN_LIMIT_REACHED') return planLimitText(t, error.body);
  return t('x-import') + code;
}

// Сервер присылает, что упёрлось: resource ('trees' или 'persons'), limit и current.
// Числа дописываются как «текущее / предел» без слов, поэтому одинаково на всех языках.
function planLimitText(t, body) {
  const text = t(body && body.resource === 'trees' ? 'imp-limit-trees' : 'imp-limit-people');
  const limit = body && Number(body.limit);
  const current = body && Number(body.current);
  if (!Number.isFinite(limit) || !Number.isFinite(current)) return text;
  return `${text} (${current} / ${limit})`;
}
