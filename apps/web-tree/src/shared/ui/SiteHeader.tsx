import { useEffect, useRef } from 'react';
import type { SiteHeaderHandle, SiteHeaderUser } from '@/shared/lib/siteHeader';
import { isLang } from '@/shared/i18n';
import { useLang } from '@/shared/i18n/useLang';

interface Props {
  readonly user: SiteHeaderUser | null;
  /** Какой раздел подсвечен в меню. Для экрана древа это «древо». */
  readonly activeSection?: string;
}

/**
 * Верхняя шапка сайта на экране древа.
 *
 * Разметка не повторяется здесь заново: шапку строит общий файл
 * `apps/web/header.js`, который уже читают главная и кабинет. Четвёртая копия
 * меню разошлась бы с остальными при первой же правке — от этого в проекте
 * как раз уходили.
 *
 * Скрипт обычный, не модуль, поэтому монтируется в пустой узел через эффект,
 * как это сделано в кабинете.
 */
export function SiteHeader({ user, activeSection = 'tree' }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<SiteHeaderHandle | null>(null);
  const { lang, setLang } = useLang();

  // Шапка монтируется один раз, а язык меняется потом: колбэк берётся из
  // ссылки, иначе в замыкании навсегда останется первый `setLang`.
  const setLangRef = useRef(setLang);
  setLangRef.current = setLang;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !window.GAMLB_HEADER) return undefined;

    handleRef.current = window.GAMLB_HEADER.mount(host, {
      user,
      ...(window.GAMLB_MENU === undefined ? {} : { menu: window.GAMLB_MENU }),
      activeSection,
      // Без этого кнопки DE, EN и RU на экране древа нажимались и не делали
      // ничего: шапка зовёт обработчик, который ей передала страница, а
      // главная и кабинет передают свой, экран древа же не передавал никакого
      // (замечание владельца 25.09).
      lang,
      onLangChange: (code: string) => {
        if (isLang(code)) setLangRef.current(code);
      },
      // Войти можно только с главной: сюда без сессии не пускают.
      showAuthButtons: false,
      onNavigate: (id: string) => {
        window.location.href = `/app?section=${encodeURIComponent(id)}`;
      },
      onOpenMessages: () => {
        window.location.href = '/app?section=messages';
      },
      onLogout: () => {
        window.location.href = '/';
      }
    });

    return () => {
      handleRef.current?.destroy();
      handleRef.current = null;
    };
    // Монтируется один раз: дальше шапка обновляется через update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handleRef.current?.update({ user });
  }, [user]);

  // Смена языка перерисовывает подписи меню в уже смонтированной шапке.
  useEffect(() => {
    handleRef.current?.update({ lang });
  }, [lang]);

  return <div ref={hostRef} className="shrink-0" />;
}
