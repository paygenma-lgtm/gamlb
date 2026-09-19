/**
 * Состояние всплывающих панелей: открыта не более одной.
 *
 * Чистая функция перехода — её и проверяет тест. Хук `usePanels` оборачивает
 * её в состояние React и добавляет закрытие по клику мимо и по Escape.
 */

export type PanelId = 'visibility' | 'access' | 'appearance' | 'settings';

export type PanelState = PanelId | null;

/** Нажатие на кнопку панели: свою закрывает, чужую открывает вместо текущей. */
export function togglePanel(current: PanelState, panel: PanelId): PanelState {
  return current === panel ? null : panel;
}

/** Клик мимо панелей и Escape закрывают всё; клик внутри панели ничего не меняет. */
export function closeIfOutside(current: PanelState, clickedInside: boolean): PanelState {
  if (current === null) return null;
  return clickedInside ? current : null;
}
