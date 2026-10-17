import type { Dictionary } from './types.ts';

/**
 * Русский словарь экрана древа.
 *
 * Формулировки взяты из самого экрана: до 25.09.2026 они были вписаны прямо
 * в разметку. Ключи сгруппированы по месту, где строка видна.
 */
export const ru: Dictionary = {
  // ── Панель инструментов ──────────────────────────────────────────────
  'toolbar.search': 'Поиск по имени',
  'toolbar.searchPlaceholder': 'Имя или фамилия',
  'toolbar.searchFound': 'Найдено',
  'toolbar.searchNone': 'Никого не найдено',
  'toolbar.addPerson': 'Добавить персону',
  'toolbar.personList': 'Список персон',
  'toolbar.ancestorChart': 'Схема предков',
  'toolbar.export': 'Экспорт GEDCOM',
  'toolbar.access': 'Доступ к древу',
  'toolbar.display': 'Вид карточек',
  'toolbar.zoomIn': 'Приблизить',
  'toolbar.zoomOut': 'Отдалить',
  'toolbar.zoomFit': 'Вписать в окно',
  'toolbar.depth': 'Глубина линии',
  'toolbar.showCousins': 'Двоюродная родня',
  'toolbar.visibility': 'Видимость',
  'toolbar.accessShort': 'Доступы',
  'toolbar.appearance': 'Внешний вид',
  'toolbar.peopleList': 'Список людей',
  'toolbar.displaySettings': 'Настройки отображения',
  'toolbar.openEditor': 'Открыть редактор',
  'toolbar.cardTemplate': 'Шаблон карточки',

  // ── Шаблоны карточки ─────────────────────────────────────────────────
  'template.compact': 'Компактная',
  'template.standard': 'Обычная',
  'template.detailed': 'Подробная',
  'template.round': 'Круглая',

  // ── Переключатели вида ───────────────────────────────────────────────
  'display.lifeYears': 'Отображать годы',
  'display.avatar': 'Фотография',
  'display.ghostButtons': 'Кнопки добавления родни',
  'display.editIcon': 'Кнопки в углу карточки',
  'display.dimDeceased': 'Приглушать умерших',
  'display.completeness': 'Заполненность профиля',

  // ── Карточка на холсте ───────────────────────────────────────────────
  'card.noName': 'Без имени',
  'card.hidden': '<Скрыто>',
  'card.edit': 'Редактировать',
  'card.openCard': 'Открыть карточку',
  'card.showFamily': 'Показать семью',
  'card.addRelatives': 'Добавить родственника',
  'card.completeness': 'Заполненность профиля',
  'card.born': 'Родился(ась)',
  'card.died': 'Умер(ла)',
  'card.dnaTest': 'Есть ДНК-тест',
  'card.dnaMatches': 'Совпадения по ДНК',

  // ── Страница ДНК-совпадений человека ─────────────────────────────────
  'dna.back': '← Назад к древу',
  'dna.title': 'Совпадения по ДНК',
  'dna.loading': 'Загружаем совпадения…',
  'dna.failed': 'Не удалось загрузить совпадения.',
  'dna.retry': 'Повторить',
  'dna.empty': 'Для этого человека совпадений по ДНК пока нет.',
  'dna.count': 'совпадений',
  'dna.sharedCm': 'Общих сМ',
  'dna.segments': 'Сегментов',
  'dna.relationship': 'Родство',
  'dna.age': 'Возраст',
  'dna.inMyTree': 'В вашем древе',
  'dna.new': 'Новое',
  'dna.noName': 'Без имени',

  // ── Месяцы коротко — даты на карточке, как у MyHeritage ──────────────
  'date.month.1': 'янв',
  'date.month.2': 'фев',
  'date.month.3': 'мар',
  'date.month.4': 'апр',
  'date.month.5': 'май',
  'date.month.6': 'июн',
  'date.month.7': 'июл',
  'date.month.8': 'авг',
  'date.month.9': 'сен',
  'date.month.10': 'окт',
  'date.month.11': 'ноя',
  'date.month.12': 'дек',
  'card.closeRelatives': 'Закрыть меню добавления',
  'card.close': 'Закрыть',

  // ── Кнопки добавления родни ──────────────────────────────────────────
  'relative.father': 'Отец',
  'relative.mother': 'Мать',
  'relative.brother': 'Брат',
  'relative.sister': 'Сестра',
  'relative.son': 'Сын',
  'relative.daughter': 'Дочь',
  'relative.spouse': 'Супруг(а)',
  'relative.partner': 'Другой партнёр',
  'relative.partnerHint': 'Жена, бывшая жена, гражданская жена, …',

  // ── Боковая панель человека ──────────────────────────────────────────
  'drawer.title': 'Карточка',
  'drawer.close': 'Закрыть карточку',
  'drawer.sections': 'Разделы карточки',
  'drawer.tabOverview': 'Обзор',
  'drawer.tabEvents': 'События',
  'drawer.tabRelations': 'Связи',
  'drawer.tabNotes': 'Заметки',
  'drawer.number': 'Номер',
  'drawer.numberMissing': 'не присвоен',
  'drawer.sex': 'Пол',
  'drawer.status': 'Статус',
  'drawer.maidenName': 'Девичья фамилия',
  'drawer.privacy': 'Приватность',
  'drawer.birth': 'Рождение',
  'drawer.death': 'Смерть',
  'drawer.parents': 'Родители',
  'drawer.spouses': 'Супруги',
  'drawer.children': 'Дети',
  'drawer.edit': 'Редактировать',
  'drawer.showFamily': 'Показать семью',
  'toolbar.view': 'Вид',
  'toolbar.viewTree': 'Древо',
  'toolbar.viewAlbum': 'Альбом',
  'album.showAncestors': 'Показать предков',
  'album.showDescendants': 'Показать детей и внуков',
  'drawer.openInTree': 'Открыть в древе',
  'drawer.noYears': 'Годы жизни не указаны',
  'drawer.hiddenData': 'Данные живых людей видит только владелец дерева',
  'drawer.empty': '—',
  'drawer.noneListed': 'Не указаны',

  // ── Пол и статус ─────────────────────────────────────────────────────
  'sex.male': 'Мужской',
  'sex.female': 'Женский',
  'sex.unknown': 'Не указан',
  'status.livingMale': 'Жив',
  'status.livingFemale': 'Жива',
  'status.deceasedMale': 'Умер',
  'status.deceasedFemale': 'Умерла',
  'status.unknown': 'Неизвестно',

  // ── Приватность ──────────────────────────────────────────────────────
  'privacy.private': 'Приватная (только я)',
  'privacy.treeMembers': 'Участники дерева',
  'privacy.public': 'Публичная',

  // ── Форма человека ───────────────────────────────────────────────────
  'add.title': 'Новый человек',
  'add.relationHint': 'Связь создастся сама',
  'form.relationsHint': 'Связи правятся на дереве: кнопками добавления родни и удалением.',
  'form.givenName': 'Имя',
  'form.surname': 'Фамилия',
  'form.sex': 'Пол',
  'form.status': 'Статус',
  'form.privacy': 'Приватность',
  'form.birthDate': 'Дата рождения',
  'form.birthPlace': 'Место рождения',
  'form.deathDate': 'Дата смерти',
  'form.deathPlace': 'Место смерти',
  'form.dateHint': 'Можно неточно: 1890, ок. 1912',
  'form.cancel': 'Отмена',
  'form.save': 'Сохранить',
  'form.saving': 'Сохранение…',
  'form.saveFailed': 'Не удалось сохранить',
  'form.statusLiving': 'Жив(а)',
  'form.statusDeceased': 'Умер(ла)',
  'form.nameRequired': 'Имя обязательно',

  // ── Фотография ───────────────────────────────────────────────────────
  'photo.add': 'Добавить фото',
  'photo.replace': 'Заменить фото',
  'photo.uploading': 'Загрузка…',
  'photo.tooLarge': 'Файл слишком большой. Предел — 25 МБ.',
  'photo.badType': 'Такой файл сервер не принимает. Подойдут JPEG, PNG, WebP, GIF, HEIC.',
  'photo.noFile': 'Файл не дошёл до сервера. Попробуйте ещё раз.',
  'photo.noPerson': 'Человек не найден: возможно, карточку удалили в другой вкладке.',
  'photo.noRights': 'Нет прав на изменение этого дерева.',
  'photo.failed': 'Не удалось загрузить фотографию. Попробуйте ещё раз.',

  // ── Удаление ─────────────────────────────────────────────────────────
  'delete.button': 'Удалить из дерева',
  'delete.confirm': 'Удалить из дерева?',
  'delete.warning':
    'Человек и его связи пропадут с экрана. Сохраните древо файлом, прежде чем удалять: вернуть удалённое сейчас нельзя.',
  'delete.saveTree': 'Сохранить древо в файл',
  'delete.cancel': 'Отмена',
  'delete.apply': 'Удалить',
  'delete.deleting': 'Удаление…',
  'delete.failed': 'Не удалось удалить',

  // ── Список персон ────────────────────────────────────────────────────
  'list.title': 'Список персон',
  'list.close': 'Закрыть список',
  'list.byKinship': 'По родству',
  'list.byAlphabet': 'По алфавиту',
  'list.empty': 'В дереве пока никого нет',
  'list.count': 'Человек в списке',

  // ── Схема предков ────────────────────────────────────────────────────
  'chart.title': 'Схема предков',
  'chart.close': 'Закрыть схему',
  'chart.reroot': 'Сделать корнем',
  'chart.empty': 'У этого человека нет известных предков',

  // ── Холст и состояния ────────────────────────────────────────────────
  'canvas.label': 'Схема семейного древа',
  'canvas.peopleCount': 'человек в дереве',
  'canvas.found': 'Найдено',
  'canvas.of': 'из',
  'canvas.loadFailed': 'Не удалось загрузить древо.',
  'canvas.unknownError': 'Неизвестная ошибка',
  'canvas.retry': 'Повторить',
  'canvas.empty': 'В дереве пока никого нет. Добавьте первого человека.',
  'boot.loading': 'Загрузка древа…',
  'boot.noTree': 'У вас пока нет дерева — открываем кабинет, чтобы его создать.',
  'boot.failed': 'Не удалось загрузить древо. Обновите страницу или попробуйте позже.',
  'toolbar.visibilityTitle': 'Видимость древа',
  'toolbar.showCousinsLong': 'Показать двоюродную родню',
  'toolbar.showCousinsHint': 'Братья и сёстры предков со своими детьми: дяди, тёти и двоюродные.',

  // ── Общее ────────────────────────────────────────────────────────────
  'common.skipToContent': 'Перейти к содержимому',
  'common.loading': 'Загрузка…'
};
