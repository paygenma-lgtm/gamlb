// Расчёт пейджера списков админки. Отдельно от компонента, чтобы проверять без браузера.

export const ADMIN_PAGE = 50;

/**
 * total — всего записей по текущим условиям; limit и offset — как в ответе сервера;
 * count — сколько строк пришло на этой странице.
 */
export function pagerState({ total, limit, offset, count }) {
  const lastOffset = total > 0 ? Math.floor((total - 1) / limit) * limit : 0;
  return {
    // Пейджер остаётся и на дальней странице, если записи успели убрать: иначе выхода нет.
    visible: total > limit || offset > 0,
    from: total > 0 && count > 0 ? offset + 1 : 0,
    to: count > 0 ? offset + count : 0,
    canPrev: offset > 0,
    canNext: offset + limit < total,
    prevOffset: Math.max(0, offset - limit),
    nextOffset: offset + limit,
    lastOffset,
    // Страница пустая, хотя записи есть: сервер ответил за пределом списка.
    outOfRange: total > 0 && count === 0
  };
}
