const HISTORY_PREFIX = 'gamlb_search_history:';
const HISTORY_LIMIT = 4;
const HISTORY_FIELDS = [
  'q',
  'type',
  'firstName',
  'lastName',
  'birthYear',
  'birthPlace',
  'deathYear',
  'deathPlace',
  'fatherName',
  'motherName',
  'spouseName',
  'immYear',
  'immPlace',
  'gender',
  'period',
  'exact',
];

function cleanParams(filters) {
  return Object.fromEntries(
    HISTORY_FIELDS.flatMap((key) => {
      const value = filters?.[key];
      if (typeof value === 'boolean') return [[key, value]];
      if (typeof value !== 'string' && typeof value !== 'number') return [];
      const cleaned = String(value).trim().replace(/\s+/g, ' ');
      return cleaned ? [[key, cleaned]] : [];
    })
  );
}

function queryKey(params) {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(params)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => [
          key,
          typeof value === 'string' ? value.toLocaleLowerCase() : value,
        ])
    )
  );
}

function storageKey(userId) {
  return `${HISTORY_PREFIX}${encodeURIComponent(userId)}`;
}

function hasSearchCriteria(params) {
  const valueFields = [
    'q',
    'firstName',
    'lastName',
    'birthYear',
    'birthPlace',
    'deathYear',
    'deathPlace',
    'fatherName',
    'motherName',
    'spouseName',
    'immYear',
    'immPlace',
  ];
  return valueFields.some((key) => params[key]) ||
    (params.type && params.type !== 'all') ||
    (params.gender && params.gender !== 'any') ||
    (params.period && params.period !== 'all');
}

export function readSearchHistory(storage, userId) {
  if (!userId) return { items: [], available: false };
  try {
    const raw = storage.getItem(storageKey(userId));
    if (!raw) return { items: [], available: true };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { items: [], available: false };

    const items = [];
    const seen = new Set();
    for (const entry of parsed) {
      const params = cleanParams(entry?.params);
      if (!Object.keys(params).length) continue;
      const key = queryKey(params);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ params });
      if (items.length === HISTORY_LIMIT) break;
    }
    return { items, available: true };
  } catch {
    return { items: [], available: false };
  }
}

export function saveSearchHistory(storage, userId, filters) {
  if (!userId) return false;
  const params = cleanParams(filters);
  if (!hasSearchCriteria(params)) return true;

  try {
    const current = readSearchHistory(storage, userId);
    if (!current.available) return false;
    const key = queryKey(params);
    const items = [
      { params },
      ...current.items.filter((entry) => queryKey(entry.params) !== key),
    ].slice(0, HISTORY_LIMIT);
    storage.setItem(storageKey(userId), JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function clearSearchHistory(storage, userId) {
  if (!userId) return false;
  try {
    storage.removeItem(storageKey(userId));
    return true;
  } catch {
    return false;
  }
}

export const SEARCH_HISTORY_LIMIT = HISTORY_LIMIT;
