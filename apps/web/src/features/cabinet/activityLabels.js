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
