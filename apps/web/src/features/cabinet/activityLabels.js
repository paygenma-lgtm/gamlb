// Подписи действий в ленте активности дерева (ключи i18n.jsx, act-*).
// Общие для вкладки «Активность» и для панели кабинета.
export const ACTIVITY_LABELS = {
  'create:person': 'act-person-add', 'update:person': 'act-person-edit', 'delete:person': 'act-person-del',
  'create:relationship': 'act-rel-add', 'delete:relationship': 'act-rel-del',
  'invite:member': 'act-invite'
};

export function activityLabelKey(item) {
  return ACTIVITY_LABELS[item.action + ':' + item.entity_type] || 'act-other';
}

// Окно группировки: записи одного пользователя и одного типа, идущие подряд с
// паузой между соседними не больше часа, сворачиваются в одну карточку.
export const ACTIVITY_GROUP_WINDOW_MS = 60 * 60 * 1000;
const SUMMARY_SHOWN = 3;

// items — записи ленты от новых к старым (так их отдаёт сервер). Порядок не меняется.
// Запись без имени пользователя не группируется: нельзя утверждать, что это один человек.
export function groupActivity(items, windowMs = ACTIVITY_GROUP_WINDOW_MS) {
  const groups = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    const sameKind = last && last.user_name && last.user_name === item.user_name
      && last.action === item.action && last.entity_type === item.entity_type;
    const gap = last ? new Date(last.oldest_at).getTime() - new Date(item.created_at).getTime() : 0;
    if (sameKind && gap >= 0 && gap <= windowMs) {
      last.count += 1;
      last.oldest_at = item.created_at;
      if (item.summary) last.summaries.push(item.summary);
    } else {
      groups.push({
        id: item.id, action: item.action, entity_type: item.entity_type, user_name: item.user_name,
        created_at: item.created_at, oldest_at: item.created_at, count: 1,
        summaries: item.summary ? [item.summary] : []
      });
    }
  }
  return groups.map(group => {
    const unique = [...new Set(group.summaries)];
    const rest = unique.length - SUMMARY_SHOWN;
    const summary = unique.slice(0, SUMMARY_SHOWN).join(', ') + (rest > 0 ? ` +${rest}` : '');
    return { ...group, summary };
  });
}
