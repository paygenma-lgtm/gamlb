import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { PanelId, PanelState } from './panels';
import { closeIfOutside, togglePanel } from './panels';

interface PanelsApi {
  readonly open: PanelState;
  readonly toggle: (panel: PanelId) => void;
  readonly close: () => void;
  /** Корень панели инструментов: клик внутри него панели не закрывает. */
  readonly rootRef: RefObject<HTMLDivElement>;
}

/**
 * Единый хук панелей: аккордеон, закрытие по клику мимо и по Escape.
 *
 * Слушатели вешаются на документ только пока какая-то панель открыта —
 * иначе каждый клик по холсту проходил бы через лишний обработчик.
 */
export function usePanels(): PanelsApi {
  const [open, setOpen] = useState<PanelState>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const toggle = useCallback((panel: PanelId) => setOpen((current) => togglePanel(current, panel)), []);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    if (open === null) return undefined;

    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      const inside = root !== null && event.target instanceof Node && root.contains(event.target);
      setOpen((current) => closeIfOutside(current, inside));
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return { open, toggle, close, rootRef };
}
