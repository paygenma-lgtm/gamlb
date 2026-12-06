// Текст ошибки импорта GEDCOM. Отказ из-за цикла предков объясняется словами:
// человек должен понять, что исправлять в файле.
export function gedcomImportError(t, error, emptyFile) {
  if (emptyFile) return t('imp-empty-file');
  const code = (error.body && error.body.error) || error.message;
  if (code === 'RELATIONSHIP_CYCLE') return t('imp-cycle');
  return t('x-import') + code;
}
