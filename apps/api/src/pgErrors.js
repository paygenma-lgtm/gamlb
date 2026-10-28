// Ошибки PostgreSQL, вызванные неверным вводом пользователя, а не сбоем сервера:
// 22P02 — неверное представление (например, не uuid в адресе),
// 22007 — неверный формат даты, 22008 — дата вне допустимого диапазона.
const INPUT_ERROR_CODES = new Set(['22P02', '22007', '22008']);

export function isPgInputError(error) {
  return Boolean(error) && typeof error.code === 'string' && INPUT_ERROR_CODES.has(error.code);
}
