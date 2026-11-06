import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DIAGRAM } from '../model/diagramLayout';
import type { DiagramLayout } from '../model/diagramLayout';
import { useLang } from '@/shared/i18n/useLang';

/** Что нужно меню о человеке на карточке. */
export interface CardEntry {
  readonly name: string;
  /** Скрыт сервером: кружка «…» и меню нет, чтобы не раскрыть скрытое. */
  readonly masked: boolean;
  /** Адрес поиска по человеку; null — пункта «Исследовать персону» нет. */
  readonly researchHref: string | null;
}

interface Props {
  readonly layout: DiagramLayout;
  /** SVG-строка схемы (экранная; файл и печать собираются отдельно и кружка не содержат). */
  readonly svg: string;
  readonly entryOf: (personId: string) => CardEntry;
  readonly onClickCard: (event: React.MouseEvent<HTMLDivElement>) => void;
  readonly onKeyCard: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  readonly onOpenTree: (personId: string) => void;
  readonly onOpenProfile: (personId: string) => void;
}

const MENU_WIDTH = 220;
const ITEM_HEIGHT = 40;
/** Кружок «…»: диаметр на мыши и на сенсорном экране (там наведения нет, кружок виден всегда). */
const DOTS = 24;
const EDGE = 8;

interface OpenMenu {
  readonly index: number;
  readonly left: number;
  readonly top: number;
}

/**
 * Схема «Отношения» с кружком «…» у правого верхнего угла карточки: появляется при наведении
 * или фокусе, по нему — меню «Посмотреть его дерево», «Посмотреть профиль», «Исследовать персону».
 * Кружок и меню — отдельный слой поверх SVG, в строку схемы для файла и печати не входят.
 */
export function DiagramView({ layout, svg, entryOf, onClickCard, onKeyCard, onOpenTree, onOpenProfile }: Props) {
  const { t } = useLang();
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgHostRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState({ scale: 1, left: 0 });
  const [hovered, setHovered] = useState<number | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const dotRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const menuRef = useRef<HTMLDivElement>(null);

  // Масштаб (схема может сжиматься до ширины окна) и сдвиг слева (схема стоит по центру).
  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const host = svgHostRef.current;
    const drawn = host?.querySelector('svg');
    if (!wrap || !drawn) return;
    const rect = drawn.getBoundingClientRect();
    const base = wrap.getBoundingClientRect();
    const scale = layout.width > 0 ? rect.width / layout.width : 1;
    const left = rect.left - base.left + wrap.scrollLeft;
    setGeometry((current) => (Math.abs(current.scale - scale) < 0.0005 && Math.abs(current.left - left) < 0.5 ? current : { scale, left }));
  }, [layout.width]);

  useLayoutEffect(() => {
    measure();
  }, [measure, svg]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(wrap);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const openIndex = useRef<number | null>(null);
  useEffect(() => {
    openIndex.current = menu ? menu.index : null;
  }, [menu]);
  const close = useCallback((restoreFocus: boolean) => {
    const index = openIndex.current;
    setMenu(null);
    if (restoreFocus && index !== null) dotRefs.current.get(index)?.focus();
  }, []);

  // Меню закрывается при смене схемы, прокрутке и изменении размера окна.
  useEffect(() => {
    setMenu(null);
  }, [layout]);
  useEffect(() => {
    if (!menu) return;
    const shut = () => close(false);
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', shut, true);
    // Escape закрывает только меню: общий обработчик страницы (снятие выбора, закрытие панели) не должен сработать.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      close(true);
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shut, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [menu, close]);
  useEffect(() => {
    if (menu) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [menu]);

  const onOver = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const holder = target.closest('[data-person-card],[data-card-dots]');
    const raw = holder?.getAttribute('data-person-card') ?? holder?.getAttribute('data-card-dots');
    setHovered(raw === null || raw === undefined ? null : Number(raw));
  };

  const openMenu = (index: number, count: number) => {
    const button = dotRefs.current.get(index);
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const height = count * ITEM_HEIGHT + 8;
    let left = rect.left;
    if (left + MENU_WIDTH > window.innerWidth - EDGE) left = rect.right - MENU_WIDTH;
    left = Math.max(EDGE, left);
    let top = rect.bottom + 4;
    if (top + height > window.innerHeight - EDGE) top = Math.max(EDGE, rect.top - 4 - height);
    setMenu({ index, left, top });
  };

  const { cardWidth } = DIAGRAM;
  const menuNode = menu ? layout.nodes[menu.index] : undefined;
  const menuEntry = menuNode ? entryOf(menuNode.id) : null;
  const items: { key: string; label: string; run?: () => void; href?: string }[] =
    menuNode && menuEntry
      ? [
          { key: 'tree', label: t('rel.menu.tree'), run: () => onOpenTree(menuNode.id) },
          { key: 'profile', label: t('rel.menu.profile'), run: () => onOpenProfile(menuNode.id) },
          ...(menuEntry.researchHref ? [{ key: 'research', label: t('rel.menu.research'), href: menuEntry.researchHref }] : [])
        ]
      : [];

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const list = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? (at + 1) % list.length : (at - 1 + list.length) % list.length;
    list[next]?.focus();
  };

  return (
    <div
      ref={wrapRef}
      className="relative mt-4 overflow-x-auto"
      onMouseOver={onOver}
      onMouseLeave={() => setHovered(null)}
    >
      {/* Разметку собирает diagramSvg: всё, что пришло от людей, экранировано там. */}
      <div ref={svgHostRef} onClick={onClickCard} onKeyDown={onKeyCard} dangerouslySetInnerHTML={{ __html: svg }} />

      <div className="pointer-events-none absolute inset-0">
        {layout.nodes.map((node, index) => {
          const entry = entryOf(node.id);
          if (entry.masked) return null;
          const visible = hovered === index || menu?.index === index;
          return (
            <button
              key={`${node.id}-${index}`}
              type="button"
              data-card-dots={index}
              ref={(element) => {
                if (element) dotRefs.current.set(index, element);
                else dotRefs.current.delete(index);
              }}
              aria-label={`${t('rel.menu.open')}: ${entry.name}`}
              aria-haspopup="menu"
              aria-expanded={menu?.index === index}
              onClick={() => openMenu(index, 2 + (entry.researchHref ? 1 : 0))}
              style={{
                left: geometry.left + (node.x + cardWidth - 15) * geometry.scale,
                top: (node.y + 15) * geometry.scale,
                width: DOTS,
                height: DOTS
              }}
              className={`pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-[#16293e] text-white shadow focus:opacity-100 [@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:h-8 [@media(pointer:coarse)]:w-8 ${
                visible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                <circle cx="3" cy="7" r="1.3" />
                <circle cx="7" cy="7" r="1.3" />
                <circle cx="11" cy="7" r="1.3" />
              </svg>
            </button>
          );
        })}
      </div>

      {menu && menuNode && menuEntry
        ? createPortal(
            <>
              <button type="button" aria-label={t('rel.closePicker')} onClick={() => close(false)} className="fixed inset-0 z-40 cursor-default" />
              <div
                ref={menuRef}
                role="menu"
                aria-label={`${t('rel.menu.open')}: ${menuEntry.name}`}
                onKeyDown={moveFocus}
                style={{ position: 'fixed', left: menu.left, top: menu.top, width: MENU_WIDTH }}
                className="z-50 rounded-lg border border-white/[.16] bg-[#16293e] py-1 text-sm text-[#cfe0ec] shadow-xl"
              >
                {items.map((item) =>
                  item.href ? (
                    <a
                      key={item.key}
                      role="menuitem"
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => close(false)}
                      style={{ height: ITEM_HEIGHT }}
                      className="flex w-full items-center px-4 text-left hover:bg-white/10 focus:bg-white/10 focus:outline-none"
                    >
                      {item.label}
                    </a>
                  ) : (
                    <button
                      key={item.key}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        close(false);
                        item.run?.();
                      }}
                      style={{ height: ITEM_HEIGHT }}
                      className="flex w-full items-center px-4 text-left hover:bg-white/10 focus:bg-white/10 focus:outline-none"
                    >
                      {item.label}
                    </button>
                  )
                )}
              </div>
            </>,
            document.body
          )
        : null}
    </div>
  );
}
