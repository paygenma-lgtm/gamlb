// Название нового дерева при импорте GEDCOM: имя файла без пути и расширения,
// лишние пробелы сжаты, длина не больше 120 символов (treeSchema на сервере).
// Пустое имя заменяется переданным запасным.
export const TREE_NAME_MAX = 120;

export function treeNameFromFile(fileName, fallback = '') {
  const base = String(fileName || '').split(/[\\/]/).pop();
  const withoutExt = base.replace(/\.(ged|gedx)$/i, '');
  const name = withoutExt.replace(/\s+/g, ' ').trim().slice(0, TREE_NAME_MAX).trim();
  return name || String(fallback || '').trim().slice(0, TREE_NAME_MAX);
}
