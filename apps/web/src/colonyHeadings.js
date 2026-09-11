// Идентификаторы заголовков меню материнских колоний.
//
// Отдельная ось от forumSections.js: там 7 разделов распределяют обсуждения
// по регионам расселения, здесь 12 заголовков каталогизируют сами колонии для
// генеалогического поиска. Совпадающие id (prussia, old_samara, new_samara,
// turkestan) у двух осей означают разные вещи и не взаимозаменяемы.
//
// Названия материнских колоний и сёл — исторические данные (таблицы
// forum_mother_colonies и forum_settlements), не текст интерфейса: хранятся
// в базе как есть, языку интерфейса не подчиняются. Названия самих 12
// заголовков — навигационные подписи и живут в словарях
// apps/web/src/i18n.jsx под ключами colony-heading-<id>.
//
// Точная копия этого файла лежит в apps/api/src/colonyHeadings.js — по той же
// причине, что у forumSections.js: packages/domain не подключён как рабочее
// пространство. При изменении списка правятся оба файла.
//
// Идентификаторы хранятся в forum_colony_headings.id и в внешних ключах на
// него. Менять их нельзя без миграции.

export const COLONY_HEADING_IDS = [
  'prussia',
  'saratov',
  'khortitsa',
  'volhynia',
  'molochna',
  'black_sea',
  'am_trakt',
  'old_samara',
  'kuban',
  'new_samara',
  'turkestan',
  'other'
];

export function isColonyHeading(id) {
  return COLONY_HEADING_IDS.includes(id);
}

/** Ключ перевода названия заголовка меню колоний. */
export function colonyHeadingKey(id) {
  return 'colony-heading-' + id;
}
