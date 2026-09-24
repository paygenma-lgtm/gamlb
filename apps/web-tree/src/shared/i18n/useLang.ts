import { useCallback, useEffect, useState } from 'react';
import {
  isLang,
  LANG_CHANGE_EVENT,
  LANG_STORAGE_KEY,
  readStoredLang,
  storeLang,
  translate
} from './index.ts';
import type { Lang } from './types.ts';

export interface LangState {
  readonly lang: Lang;
  /** Перевод по ключу на текущем языке. */
  readonly t: (key: string) => string;
  readonly setLang: (next: Lang) => void;
}

/**
 * Текущий язык экрана.
 *
 * Слушает оба источника смены: своё событие внутри вкладки и `storage` из
 * соседних. Второе нужно, потому что язык общий на весь сайт: переключили в
 * кабинете в другой вкладке — экран древа обязан догнать, не дожидаясь
 * перезагрузки.
 *
 * Хук намеренно без контекста: состояние — одна строка, а провайдер поверх
 * всего дерева заставлял бы перерисовывать холст на каждое изменение.
 * Компоненты, которым перевод не нужен, хук просто не зовут.
 */
export function useLang(): LangState {
  const [lang, setLangState] = useState<Lang>(readStoredLang);

  useEffect(() => {
    // Атрибут страницы держим в согласии с выбором: по нему браузер выбирает
    // правила переносов, а поисковики — язык страницы.
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const onSameTab = (event: Event) => {
      const next = (event as CustomEvent<unknown>).detail;
      if (isLang(next)) setLangState(next);
    };
    const onOtherTab = (event: StorageEvent) => {
      if (event.key !== LANG_STORAGE_KEY) return;
      if (isLang(event.newValue)) setLangState(event.newValue);
    };
    window.addEventListener(LANG_CHANGE_EVENT, onSameTab);
    window.addEventListener('storage', onOtherTab);
    return () => {
      window.removeEventListener(LANG_CHANGE_EVENT, onSameTab);
      window.removeEventListener('storage', onOtherTab);
    };
  }, []);

  const t = useCallback((key: string) => translate(lang, key), [lang]);
  const setLang = useCallback((next: Lang) => storeLang(next), []);

  return { lang, t, setLang };
}
