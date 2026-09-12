/**
 * Единый источник главного меню GAMLB.
 *
 * Файл читают обе страницы: статическая index.html подключает его обычным
 * тегом script, кабинет (app.html + main.jsx) — тем же тегом и берёт данные
 * из window.GAMLB_MENU. Пункт добавляется здесь один раз и появляется в обоих
 * местах; раньше список вёлся в двух файлах и они разъезжались.
 *
 * Подписи лежат прямо здесь, а не в словарях переводов: словари у страниц
 * разные, и ключи в них называются по-разному.
 *
 * id пункта — это раздел кабинета: по нему строится адрес /app?section=<id>
 * и по нему же кабинет переключает экран без перезагрузки.
 */
window.GAMLB_MENU = [
  {
    id: 'main',
    labels: { ru: 'Главное', de: 'Hauptseite', en: 'Main' },
    items: [
      { id: 'forum',         labels: { ru: 'Форум сообщества', de: 'Forum',            en: 'Community forum' } },
      { id: 'history',       labels: { ru: 'История меннонитов', de: 'Geschichte der Mennoniten', en: 'Mennonite History' } },
      { id: 'blog',          labels: { ru: 'Блог',             de: 'Blog',             en: 'Blog' } },
      { id: 'events',        labels: { ru: 'События',          de: 'Veranstaltungen',  en: 'Events' } },
      { id: 'activity',      labels: { ru: 'Лента обновлений', de: 'Aktivität',        en: 'Activity' } },
      { id: 'access',        labels: { ru: 'Участники',        de: 'Mitglieder',       en: 'Members' } },
      { id: 'anniversaries', labels: { ru: 'Дни рождения',     de: 'Geburtstage',      en: 'Birthdays' } }
    ]
  },
  {
    id: 'tree',
    labels: { ru: 'Древо', de: 'Stammbaum', en: 'Tree' },
    items: [
      // «Обзор» — начальный экран кабинета. Раньше он и три пункта ниже
      // (экспорт/импорт, резервная копия, управление) жили в боковом подменю
      // navDefs, которое давно не рисуется, и попасть в них можно было только
      // по прямому адресу. Возвращены в меню 12.09.2026.
      { id: 'overview',     labels: { ru: 'Обзор',                    de: 'Übersicht',            en: 'Overview' } },
      // Единственный пункт с собственным адресом: древо живёт на главной
      // странице, а не разделом кабинета. Остальные строятся как /app?section=<id>.
      { id: 'my-tree', href: '/', labels: { ru: 'Моё древо', de: 'Mein Stammbaum', en: 'My tree' } },
      { id: 'persons',      labels: { ru: 'Список персон',            de: 'Personenliste',        en: 'People' } },
      { id: 'photos',       labels: { ru: 'Мои фото',                 de: 'Meine Fotos',          en: 'My photos' } },
      { id: 'import',       labels: { ru: 'Экспорт и импорт',         de: 'Export/Import',        en: 'Export/Import' } },
      { id: 'backup',       labels: { ru: 'Резервная копия',          de: 'Datensicherung',       en: 'Backup' } },
      { id: 'manage',       labels: { ru: 'Управление деревом',       de: 'Verwaltung',           en: 'Management' } },
      { id: 'messages',     labels: { ru: 'Сообщения',                de: 'Nachrichten',          en: 'Messages' } },
      { id: 'consistency',  labels: { ru: 'Проверка согласованности', de: 'Konsistenzprüfung',    en: 'Consistency' } },
      { id: 'duplicates',   labels: { ru: 'Дубликаты',                de: 'Duplikate',            en: 'Duplicates' } },
      { id: 'kinship',      labels: { ru: 'Кто кому кем приходится',  de: 'Verwandtschaftsgrad',  en: 'Relationship' } },
      { id: 'tree-stats',   labels: { ru: 'Статистика древа',         de: 'Statistik',            en: 'Statistics' } },
      { id: 'tree-matches', labels: { ru: 'Совпадения деревьев',      de: 'Übereinstimmungen',    en: 'Tree matches' } }
    ]
  },
  {
    id: 'analysis',
    labels: { ru: 'Анализ', de: 'Analyse', en: 'Analysis' },
    items: [
      { id: 'timeline',   labels: { ru: 'Хронология',     de: 'Chronologie',   en: 'Timeline' } },
      { id: 'family-map', labels: { ru: 'Семейная карта', de: 'Familienkarte', en: 'Family map' } },
      { id: 'sources',    labels: { ru: 'Источники',      de: 'Quellen',       en: 'Sources' } }
    ]
  },
  {
    id: 'archive',
    labels: { ru: 'Архив', de: 'Archiv', en: 'Archive' },
    items: [
      { id: 'archive', labels: { ru: 'Архивная база', de: 'Archivdatenbank', en: 'Archive database' } }
    ]
  },
  {
    id: 'dna',
    labels: { ru: 'ДНК', de: 'DNA', en: 'DNA' },
    items: [
      { id: 'dna',  labels: { ru: 'ДНК-тесты и совпадения', de: 'DNA-Tests und Übereinstimmungen', en: 'DNA tests and matches' } },
      { id: 'ydna', labels: { ru: 'Y-ДНК',                  de: 'Y-DNA',                           en: 'Y-DNA' } }
    ]
  },
  {
    id: 'search',
    labels: { ru: 'Поиск', de: 'Suche', en: 'Search' },
    // Поиск живёт на отдельной странице, а не разделом кабинета.
    href: '/search',
    items: []
  }
];
