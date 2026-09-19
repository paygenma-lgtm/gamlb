/**
 * Подвал сайта: правовые страницы обязаны быть достижимы с любой страницы.
 * Раскладка та же, что на главной и в кабинете — строка прав справа,
 * ссылки по центру, полоса минимальной высоты.
 */
export function SiteFooter() {
  return (
    <footer className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 bg-[#0d1f31] px-4 py-2 text-xs text-[#8ba1b3]">
      <span aria-hidden="true" />
      <nav className="flex flex-wrap justify-center gap-4" aria-label="Юридическое">
        <a className="text-[#cfe0ec] hover:text-accent" href="/legal/datenschutz.html">
          Защита данных
        </a>
        <a className="text-[#cfe0ec] hover:text-accent" href="/legal/nutzungsbedingungen.html">
          Условия пользования
        </a>
        <a className="text-[#cfe0ec] hover:text-accent" href="/legal/impressum.html">
          Выходные данные
        </a>
        <a className="text-[#cfe0ec] hover:text-accent" href="/legal/kontakt.html">
          Контакты
        </a>
      </nav>
      <p className="justify-self-end text-[11px]">© 2026 GAMLB — Все права защищены</p>
    </footer>
  );
}
