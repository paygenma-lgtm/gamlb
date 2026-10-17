import type { Dictionary } from './types.ts';

/**
 * Английский словарь экрана древа.
 *
 * Термины сверены с англоязычной частью кабинета (`apps/web/src/i18n.jsx`,
 * раздел `en`) и с принятыми в генеалогии словами: `Ahnentafel` по-английски
 * называется `Ancestor chart`, `Stammbaum` — `Family tree`, GEDCOM остаётся
 * как есть.
 */
export const en: Dictionary = {
  // ── Панель инструментов ──────────────────────────────────────────────
  'toolbar.search': 'Search by name',
  'toolbar.searchPlaceholder': 'Given name or surname',
  'toolbar.searchFound': 'Found',
  'toolbar.searchNone': 'No one found',
  'toolbar.addPerson': 'Add person',
  'toolbar.personList': 'People',
  'toolbar.ancestorChart': 'Ancestor chart',
  'toolbar.export': 'GEDCOM export',
  'toolbar.access': 'Tree access',
  'toolbar.display': 'Card appearance',
  'toolbar.zoomIn': 'Zoom in',
  'toolbar.zoomOut': 'Zoom out',
  'toolbar.zoomFit': 'Fit to window',
  'toolbar.depth': 'Line depth',
  'toolbar.showCousins': 'Cousins',
  'toolbar.visibility': 'Visibility',
  'toolbar.accessShort': 'Access',
  'toolbar.appearance': 'Appearance',
  'toolbar.peopleList': 'People list',
  'toolbar.displaySettings': 'Display settings',
  'toolbar.openEditor': 'Open the editor',
  'toolbar.cardTemplate': 'Card template',

  // ── Шаблоны карточки ─────────────────────────────────────────────────
  'template.compact': 'Compact',
  'template.standard': 'Standard',
  'template.detailed': 'Detailed',
  'template.round': 'Round',

  // ── Переключатели вида ───────────────────────────────────────────────
  'display.lifeYears': 'Show life years',
  'display.avatar': 'Photo',
  'display.ghostButtons': 'Buttons for adding relatives',
  'display.editIcon': 'Buttons in the card corner',
  'display.dimDeceased': 'Dim the deceased',
  'display.completeness': 'Profile completeness',

  // ── Карточка на холсте ───────────────────────────────────────────────
  'card.noName': 'No name',
  'card.hidden': '<Private>',
  'card.edit': 'Edit',
  'card.openCard': 'Open card',
  'card.showFamily': 'Show family',
  'card.addRelatives': 'Add relative',
  'card.completeness': 'Profile completeness',
  'card.born': 'Born',
  'card.died': 'Died',
  'card.dnaTest': 'Has a DNA test',
  'card.dnaMatches': 'DNA matches',

  // ── Страница ДНК-совпадений человека ─────────────────────────────────
  'dna.back': '← Back to the tree',
  'dna.title': 'DNA matches',
  'dna.loading': 'Loading matches…',
  'dna.failed': 'The matches could not be loaded.',
  'dna.retry': 'Try again',
  'dna.empty': 'There are no DNA matches for this person yet.',
  'dna.count': 'matches',
  'dna.sharedCm': 'Shared cM',
  'dna.segments': 'Segments',
  'dna.relationship': 'Relationship',
  'dna.age': 'Age',
  'dna.inMyTree': 'In your tree',
  'dna.new': 'New',
  'dna.noName': 'No name',

  // ── Месяцы коротко — даты на карточке, как у MyHeritage ──────────────
  'date.month.1': 'Jan',
  'date.month.2': 'Feb',
  'date.month.3': 'Mar',
  'date.month.4': 'Apr',
  'date.month.5': 'May',
  'date.month.6': 'Jun',
  'date.month.7': 'Jul',
  'date.month.8': 'Aug',
  'date.month.9': 'Sep',
  'date.month.10': 'Oct',
  'date.month.11': 'Nov',
  'date.month.12': 'Dec',
  'card.closeRelatives': 'Close the add menu',
  'card.close': 'Close',

  // ── Кнопки добавления родни ──────────────────────────────────────────
  'relative.father': 'Father',
  'relative.mother': 'Mother',
  'relative.brother': 'Brother',
  'relative.sister': 'Sister',
  'relative.son': 'Son',
  'relative.daughter': 'Daughter',
  'relative.spouse': 'Spouse',
  'relative.partner': 'Another partner',
  'relative.partnerHint': 'Wife, former wife, common-law wife, …',

  // ── Боковая панель человека ──────────────────────────────────────────
  'drawer.title': 'Card',
  'drawer.close': 'Close card',
  'drawer.sections': 'Card sections',
  'drawer.tabOverview': 'Overview',
  'drawer.tabEvents': 'Events',
  'drawer.tabRelations': 'Relations',
  'drawer.tabNotes': 'Notes',
  'drawer.number': 'Number',
  'drawer.numberMissing': 'not assigned',
  'drawer.sex': 'Sex',
  'drawer.status': 'Status',
  'drawer.maidenName': 'Maiden name',
  'drawer.privacy': 'Privacy',
  'drawer.birth': 'Birth',
  'drawer.death': 'Death',
  'drawer.parents': 'Parents',
  'drawer.spouses': 'Spouses',
  'drawer.children': 'Children',
  'drawer.edit': 'Edit',
  'drawer.showFamily': 'Show family',
  'toolbar.view': 'View',
  'toolbar.viewTree': 'Tree',
  'toolbar.viewAlbum': 'Album',
  'album.showAncestors': 'Show ancestors',
  'album.showDescendants': 'Show children and grandchildren',
  'drawer.openInTree': 'Open in tree',
  'drawer.noYears': 'Life years not given',
  'drawer.hiddenData': 'Only the tree owner can see details of living people',
  'drawer.empty': '—',
  'drawer.noneListed': 'Not given',

  // ── Пол и статус ─────────────────────────────────────────────────────
  'sex.male': 'Male',
  'sex.female': 'Female',
  'sex.unknown': 'Not given',
  'status.livingMale': 'Living',
  'status.livingFemale': 'Living',
  'status.deceasedMale': 'Deceased',
  'status.deceasedFemale': 'Deceased',
  'status.unknown': 'Unknown',

  // ── Приватность ──────────────────────────────────────────────────────
  'privacy.private': 'Private (only me)',
  'privacy.treeMembers': 'Tree members',
  'privacy.public': 'Public',

  // ── Форма человека ───────────────────────────────────────────────────
  'add.title': 'New person',
  'add.relationHint': 'The relation is created automatically',
  'form.relationsHint':
    'Relations are edited on the tree: with the buttons for adding relatives and with deletion.',
  'form.givenName': 'Given name',
  'form.surname': 'Surname',
  'form.sex': 'Sex',
  'form.status': 'Status',
  'form.privacy': 'Privacy',
  'form.birthDate': 'Birth year or date',
  'form.birthPlace': 'Birthplace',
  'form.deathDate': 'Date of death',
  'form.deathPlace': 'Place of death',
  'form.dateHint': 'Approximate is fine: 1890, about 1912',
  'form.cancel': 'Cancel',
  'form.save': 'Save',
  'form.saving': 'Saving…',
  'form.saveFailed': 'Could not save',
  'form.statusLiving': 'Living',
  'form.statusDeceased': 'Deceased',
  'form.nameRequired': 'Given name is required',

  // ── Фотография ───────────────────────────────────────────────────────
  'photo.add': 'Add photo',
  'photo.replace': 'Replace photo',
  'photo.uploading': 'Uploading…',
  'photo.tooLarge': 'The file is too large. The limit is 25 MB.',
  'photo.badType': 'The server does not accept this file. Use JPEG, PNG, WebP, GIF or HEIC.',
  'photo.noFile': 'The file did not reach the server. Please try again.',
  'photo.noPerson': 'Person not found: the card may have been deleted in another tab.',
  'photo.noRights': 'No rights to change this tree.',
  'photo.failed': 'The photo could not be uploaded. Please try again.',

  // ── Удаление ─────────────────────────────────────────────────────────
  'delete.button': 'Remove from tree',
  'delete.confirm': 'Remove from the tree?',
  'delete.warning':
    'The person and their relations will disappear from the screen. Save the tree to a file first: deleted entries cannot be restored yet.',
  'delete.saveTree': 'Save the tree to a file',
  'delete.cancel': 'Cancel',
  'delete.apply': 'Delete',
  'delete.deleting': 'Deleting…',
  'delete.failed': 'Could not delete',

  // ── Список персон ────────────────────────────────────────────────────
  'list.title': 'People',
  'list.close': 'Close the list',
  'list.byKinship': 'By kinship',
  'list.byAlphabet': 'Alphabetically',
  'list.empty': 'The tree is still empty',
  'list.count': 'People in the list',

  // ── Схема предков ────────────────────────────────────────────────────
  'chart.title': 'Ancestor chart',
  'chart.close': 'Close the chart',
  'chart.reroot': 'Make the starting person',
  'chart.empty': 'No ancestors are known for this person',

  // ── Холст и состояния ────────────────────────────────────────────────
  'canvas.label': 'Family tree diagram',
  'canvas.peopleCount': 'people in the tree',
  'canvas.found': 'Found',
  'canvas.of': 'of',
  'canvas.loadFailed': 'Could not load the tree.',
  'canvas.unknownError': 'Unknown error',
  'canvas.retry': 'Try again',
  'canvas.empty': 'The tree is still empty. Add the first person.',
  'boot.loading': 'Loading the tree…',
  'boot.noTree': 'You do not have a tree yet — opening Settings so you can create one.',
  'boot.failed': 'Could not load the tree. Please reload the page or try again later.',
  'toolbar.visibilityTitle': 'Tree visibility',
  'toolbar.showCousinsLong': 'Show cousins',
  'toolbar.showCousinsHint': 'Siblings of ancestors with their children: uncles, aunts and cousins.',

  // ── Общее ────────────────────────────────────────────────────────────
  'common.skipToContent': 'Skip to content',
  'common.loading': 'Loading…'
};
