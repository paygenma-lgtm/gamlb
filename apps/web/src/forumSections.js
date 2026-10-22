// Идентификаторы разделов форума и конфессий.
//
// Ось навигации — региональная: семь разделов по этапам расселения. Конфессия
// не образует собственных разделов, а висит на теме одним необязательным тегом,
// чтобы можно было искать и «по региону», и «по вере», не дробя структуру.
//
// Здесь только идентификаторы. Названия и описания разделов лежат в словарях
// apps/web/src/i18n.jsx под ключами forum-sec-<id>, forum-sec-<id>-desc и
// forum-conf-<id> — как и весь остальной текст интерфейса. Из-за этого API
// не может назвать раздел словами: он отдаёт идентификатор, переводит клиент.
//
// Точная копия этого файла лежит в apps/api/src/forumSections.js —
// packages/domain не подключён как рабочее пространство, поэтому общий импорт
// между apps/api и apps/web невозможен. При изменении списка правятся оба файла.
//
// Идентификаторы хранятся в базе и участвуют в ограничениях
// forum_topics_category_chk и forum_topics_confession_chk. Менять их нельзя
// без миграции.

export const FORUM_SECTION_IDS = [
  'prussia',
  'tsarist_russia',
  'volga',
  'old_samara',
  'new_samara',
  'turkestan',
  'saratov'
];

export const FORUM_CONFESSION_IDS = [
  'mennonites',
  'lutherans',
  'baptists',
  'catholics',
  'orthodox'
];

// Раздел, в который переносятся темы без раздела: он же общий начальный период
// переселения, поэтому нейтрален для темы любой давности.
export const DEFAULT_FORUM_SECTION = 'tsarist_russia';

export function isForumSection(id) {
  return FORUM_SECTION_IDS.includes(id);
}

export function isForumConfession(id) {
  return FORUM_CONFESSION_IDS.includes(id);
}

/** Ключ перевода названия раздела. */
export function forumSectionKey(id) {
  return 'forum-sec-' + id;
}

/** Ключ перевода описания раздела. */
export function forumSectionDescKey(id) {
  return 'forum-sec-' + id + '-desc';
}

/** Ключ перевода названия конфессии. */
export function forumConfessionKey(id) {
  return 'forum-conf-' + id;
}

// Рубрикатор тем: семь групп и 27 листьев. Тема получает один или несколько
// листьев (таблица forum_topic_rubrics). Группа только раскрывает свои листья и
// сама тегом не бывает. Подписи — ключи forum-rub-<id> в apps/web/src/i18n.jsx.
// Идентификаторы хранятся в базе: менять их нельзя без миграции.
export const FORUM_RUBRIC_GROUPS = [
  { id: 'theory', leaves: ['start', 'software', 'dna'] },
  { id: 'prussian', leaves: ['west_prussia', 'east_prussia', 'pomerania', 'prussian_sources'] },
  { id: 'russia', leaves: ['routes', 'volga', 'black_sea', 'volhynia', 'turkestan', 'siberia'] },
  { id: 'exodus', leaves: ['usa', 'canada', 'south_america'] },
  { id: 'confessions', leaves: ['conf_mennonites', 'conf_lutherans', 'conf_catholics', 'conf_baptists', 'conf_orthodox'] },
  { id: 'fates', leaves: ['deportation', 'trudarmy', 'repressions'] },
  { id: 'tools', leaves: ['surnames', 'toponymy', 'old_texts'] }
];

export const FORUM_RUBRIC_IDS = FORUM_RUBRIC_GROUPS.flatMap(group => group.leaves);

// Верхняя граница числа рубрик на одной теме.
export const MAX_RUBRICS_PER_TOPIC = 8;

export function isForumRubric(id) {
  return FORUM_RUBRIC_IDS.includes(id);
}

/** Ключ перевода названия группы или листа рубрикатора. */
export function forumRubricKey(id) {
  return 'forum-rub-' + id;
}