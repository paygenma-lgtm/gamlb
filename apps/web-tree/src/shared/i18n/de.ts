import type { Dictionary } from './types.ts';

/**
 * Немецкий словарь экрана древа — основной язык сайта.
 *
 * Формулировки, которые уже были в кабинете, взяты оттуда дословно
 * (`apps/web/src/i18n.jsx`, раздел `de`), чтобы один и тот же предмет не
 * назывался на двух экранах по-разному: `Stammbaum`, `Personenliste`,
 * `Geburtsort`, `Sterbedatum`, `Mitglieder des Stammbaums`, `Vater`,
 * `Mutter`, `Bruder`, `Schwester`, `Sohn`, `Tochter`, `Ehepartner`,
 * `Bearbeiten`, `Löschen`, `Abbrechen`, `Foto hinzufügen`.
 *
 * Строки, которых в кабинете не было, написаны заново. Их проверка
 * владельцем — задача плана работ (`GAMLB-plan-rabot_<дата>.md`): немецкий у
 * сайта основной, и формулировки в нём должен утвердить носитель, а не
 * исполнитель.
 */
export const de: Dictionary = {
  // ── Панель инструментов ──────────────────────────────────────────────
  'toolbar.search': 'Namenssuche',
  'toolbar.searchPlaceholder': 'Vor- oder Nachname',
  'toolbar.searchFound': 'Gefunden',
  'toolbar.searchNone': 'Niemand gefunden',
  'toolbar.addPerson': 'Person hinzufügen',
  'toolbar.personList': 'Personenliste',
  'toolbar.ancestorChart': 'Ahnentafel',
  'toolbar.relationships': 'Beziehungen',

  // ── Beziehungen: Verwandtschaft zweier Personen ───────────────────────
  'rel.title': 'Beziehungen',
  'rel.close': '← Zurück zum Baum',
  'rel.person1': 'Person 1',
  'rel.person2': 'Person 2',
  'rel.pick': 'Person wählen',
  'rel.closePicker': 'Auswahl schließen',
  'rel.search': 'Nach Namen suchen',
  'rel.noMatches': 'Niemand gefunden',
  'rel.swap': 'Personen tauschen',
  'rel.headline': 'Verwandtschaft von {b} mit {a}: {word}',
  'rel.side.paternal': 'väterlicherseits',
  'rel.side.maternal': 'mütterlicherseits',
  'rel.chooseBoth': 'Wählen Sie zwei Personen, um ihre Verwandtschaft zu sehen.',
  'rel.same': 'Bitte wählen Sie zwei verschiedene Personen.',
  'rel.none': 'Im Stammbaum wurde zwischen diesen Personen keine Verbindung gefunden.',
  'rel.missing': 'Eine der Personen ist im Stammbaum nicht mehr vorhanden.',
  'rel.details': 'Details',
  'rel.basic': 'Basis',
  'rel.extended': 'Ausführlich',
  'rel.download': 'Herunterladen',
  'rel.print': 'Drucken',
  'rel.pngTooLarge': 'PNG ist nicht verfügbar (Bild zu groß oder vom Browser nicht erzeugt). Das Bild wurde als SVG-Datei gespeichert.',
  'rel.d.steps': 'Schritte in der Kette',
  'rel.d.ancestor': 'Gemeinsamer Vorfahre',
  'rel.d.up': 'Generationen von Person 1 bis zum Vorfahren',
  'rel.d.down': 'Generationen vom Vorfahren bis Person 2',
  'rel.d.degree': 'Verwandtschaftsgrad (römische Zählung)',
  'rel.d.cousin': 'Grad der Cousinschaft',
  'rel.d.viaMarriage': 'Die Verbindung führt über eine Ehe: gezählt werden nur die Schritte der Kette.',
  'toolbar.export': 'GEDCOM-Export',
  'toolbar.access': 'Zugriff auf den Stammbaum',
  'toolbar.display': 'Kartenansicht',
  'toolbar.zoomIn': 'Vergrößern',
  'toolbar.zoomOut': 'Verkleinern',
  'toolbar.zoomFit': 'Ins Fenster einpassen',
  'toolbar.depth': 'Tiefe der Linie',
  'toolbar.showCousins': 'Cousins und Cousinen',
  'toolbar.visibility': 'Sichtbarkeit',
  'toolbar.accessShort': 'Zugriffe',
  'toolbar.appearance': 'Darstellung',
  'toolbar.peopleList': 'Personenliste',
  'toolbar.displaySettings': 'Anzeigeeinstellungen',
  'toolbar.openEditor': 'Editor öffnen',
  'toolbar.cardTemplate': 'Kartenvorlage',

  // ── Шаблоны карточки ─────────────────────────────────────────────────
  'template.compact': 'Kompakt',
  'template.standard': 'Normal',
  'template.detailed': 'Ausführlich',
  'template.round': 'Rund',

  // ── Переключатели вида ───────────────────────────────────────────────
  'display.lifeYears': 'Lebensjahre anzeigen',
  'display.avatar': 'Foto',
  'display.ghostButtons': 'Schaltflächen zum Hinzufügen von Verwandten',
  'display.editIcon': 'Schaltflächen in der Kartenecke',
  'display.dimDeceased': 'Verstorbene abschwächen',
  'display.completeness': 'Vollständigkeit des Profils',

  // ── Карточка на холсте ───────────────────────────────────────────────
  'card.noName': 'Ohne Namen',
  'card.hidden': '<Privat>',
  'card.edit': 'Bearbeiten',
  'card.openCard': 'Karte öffnen',
  'card.showFamily': 'Familie anzeigen',
  'card.addRelatives': 'Verwandten hinzufügen',
  'card.completeness': 'Vollständigkeit des Profils',
  'card.born': 'Geboren',
  'card.died': 'Gestorben',
  'card.dnaTest': 'DNA-Test vorhanden',
  'card.dnaMatches': 'DNA-Übereinstimmungen',

  // ── Страница ДНК-совпадений человека ─────────────────────────────────
  'dna.back': '← Zurück zum Stammbaum',
  'dna.title': 'DNA-Übereinstimmungen',
  'dna.loading': 'Übereinstimmungen werden geladen…',
  'dna.failed': 'Die Übereinstimmungen konnten nicht geladen werden.',
  'dna.retry': 'Erneut versuchen',
  'dna.empty': 'Für diese Person gibt es noch keine DNA-Übereinstimmungen.',
  'dna.count': 'Übereinstimmungen',
  'dna.sharedCm': 'Gemeinsame cM',
  'dna.segments': 'Segmente',
  'dna.relationship': 'Verwandtschaft',
  'dna.age': 'Alter',
  'dna.inMyTree': 'In Ihrem Stammbaum',
  'dna.new': 'Neu',
  'dna.noName': 'Ohne Namen',

  // ── Месяцы коротко — даты на карточке, как у MyHeritage ──────────────
  'date.month.1': 'Jan',
  'date.month.2': 'Feb',
  'date.month.3': 'Mär',
  'date.month.4': 'Apr',
  'date.month.5': 'Mai',
  'date.month.6': 'Jun',
  'date.month.7': 'Jul',
  'date.month.8': 'Aug',
  'date.month.9': 'Sep',
  'date.month.10': 'Okt',
  'date.month.11': 'Nov',
  'date.month.12': 'Dez',
  'card.closeRelatives': 'Menü zum Hinzufügen schließen',
  'card.close': 'Schließen',

  // ── Кнопки добавления родни ──────────────────────────────────────────
  'relative.father': 'Vater',
  'relative.mother': 'Mutter',
  'relative.brother': 'Bruder',
  'relative.sister': 'Schwester',
  'relative.son': 'Sohn',
  'relative.daughter': 'Tochter',
  'relative.spouse': 'Ehepartner',
  'relative.partner': 'Weitere Partnerin oder weiterer Partner',
  'relative.partnerHint': 'Ehefrau, geschiedene Ehefrau, Lebensgefährtin, …',

  // ── Боковая панель человека ──────────────────────────────────────────
  'drawer.title': 'Karte',
  'drawer.close': 'Karte schließen',
  'drawer.sections': 'Abschnitte der Karte',
  'drawer.tabOverview': 'Übersicht',
  'drawer.tabEvents': 'Ereignisse',
  'drawer.tabRelations': 'Verbindungen',
  'drawer.tabNotes': 'Notizen',
  'drawer.number': 'Nummer',
  'drawer.numberMissing': 'nicht vergeben',
  'drawer.sex': 'Geschlecht',
  'drawer.status': 'Status',
  'drawer.maidenName': 'Geburtsname',
  'drawer.privacy': 'Privatsphäre',
  'drawer.birth': 'Geburt',
  'drawer.death': 'Tod',
  'drawer.parents': 'Eltern',
  'drawer.spouses': 'Ehepartner',
  'drawer.children': 'Kinder',
  'drawer.edit': 'Bearbeiten',
  'drawer.showFamily': 'Familie anzeigen',
  'toolbar.view': 'Ansicht',
  'toolbar.viewTree': 'Stammbaum',
  'toolbar.viewAlbum': 'Album',
  'album.showAncestors': 'Vorfahren anzeigen',
  'album.showDescendants': 'Kinder und Enkel anzeigen',
  'drawer.openInTree': 'Im Stammbaum öffnen',
  'drawer.noYears': 'Lebensjahre nicht angegeben',
  'drawer.hiddenData': 'Daten lebender Personen sieht nur der Baumbesitzer',
  'drawer.empty': '—',
  'drawer.noneListed': 'Nicht angegeben',

  // ── Пол и статус ─────────────────────────────────────────────────────
  'sex.male': 'Männlich',
  'sex.female': 'Weiblich',
  'sex.unknown': 'Nicht angegeben',
  'status.livingMale': 'Lebt',
  'status.livingFemale': 'Lebt',
  'status.deceasedMale': 'Verstorben',
  'status.deceasedFemale': 'Verstorben',
  'status.unknown': 'Unbekannt',

  // ── Приватность ──────────────────────────────────────────────────────
  'privacy.private': 'Privat (nur ich)',
  'privacy.treeMembers': 'Mitglieder des Stammbaums',
  'privacy.public': 'Öffentlich',

  // ── Форма человека ───────────────────────────────────────────────────
  'add.title': 'Neue Person',
  'add.relationHint': 'Die Verbindung entsteht automatisch',
  'form.relationsHint':
    'Verbindungen werden im Stammbaum bearbeitet: über die Schaltflächen zum Hinzufügen von Verwandten und über das Löschen.',
  'form.givenName': 'Vorname',
  'form.surname': 'Nachname',
  'form.sex': 'Geschlecht',
  'form.status': 'Status',
  'form.privacy': 'Privatsphäre',
  'form.birthDate': 'Geburtsjahr/-datum',
  'form.birthPlace': 'Geburtsort',
  'form.deathDate': 'Sterbedatum',
  'form.deathPlace': 'Sterbeort',
  'form.dateHint': 'Auch ungenau möglich: 1890, um 1912',
  'form.cancel': 'Abbrechen',
  'form.save': 'Speichern',
  'form.saving': 'Wird gespeichert…',
  'form.saveFailed': 'Speichern fehlgeschlagen',
  'form.statusLiving': 'Lebt',
  'form.statusDeceased': 'Verstorben',
  'form.nameRequired': 'Vorname ist erforderlich',

  // ── Фотография ───────────────────────────────────────────────────────
  'photo.add': 'Foto hinzufügen',
  'photo.replace': 'Foto ersetzen',
  'photo.uploading': 'Wird hochgeladen…',
  'photo.tooLarge': 'Die Datei ist zu groß. Grenze: 25 MB.',
  'photo.badType': 'Diese Datei nimmt der Server nicht an. Geeignet sind JPEG, PNG, WebP, GIF, HEIC.',
  'photo.noFile': 'Die Datei hat den Server nicht erreicht. Bitte erneut versuchen.',
  'photo.noPerson': 'Person nicht gefunden: Die Karte wurde möglicherweise in einem anderen Tab gelöscht.',
  'photo.noRights': 'Keine Berechtigung, diesen Stammbaum zu ändern.',
  'photo.failed': 'Das Foto konnte nicht hochgeladen werden. Bitte erneut versuchen.',

  // ── Удаление ─────────────────────────────────────────────────────────
  'delete.button': 'Aus dem Stammbaum löschen',
  'delete.confirm': 'Aus dem Stammbaum löschen?',
  'delete.warning':
    'Die Person und ihre Verbindungen verschwinden vom Bildschirm. Speichern Sie den Stammbaum vorher als Datei: Gelöschtes lässt sich derzeit nicht zurückholen.',
  'delete.saveTree': 'Stammbaum als Datei speichern',
  'delete.cancel': 'Abbrechen',
  'delete.apply': 'Löschen',
  'delete.deleting': 'Wird gelöscht…',
  'delete.failed': 'Löschen fehlgeschlagen',

  // ── Список персон ────────────────────────────────────────────────────
  'list.title': 'Personenliste',
  'list.close': 'Liste schließen',
  'list.byKinship': 'Nach Verwandtschaft',
  'list.byAlphabet': 'Alphabetisch',
  'list.empty': 'Im Stammbaum ist noch niemand vorhanden',
  'list.count': 'Personen in der Liste',

  // ── Схема предков ────────────────────────────────────────────────────
  'chart.title': 'Ahnentafel',
  'chart.close': 'Tafel schließen',
  'chart.reroot': 'Als Ausgangsperson festlegen',
  'chart.empty': 'Für diese Person sind keine Vorfahren bekannt',

  // ── Холст и состояния ────────────────────────────────────────────────
  'canvas.label': 'Darstellung des Stammbaums',
  'canvas.peopleCount': 'Personen im Stammbaum',
  'canvas.found': 'Gefunden',
  'canvas.of': 'von',
  'canvas.loadFailed': 'Der Stammbaum konnte nicht geladen werden.',
  'canvas.unknownError': 'Unbekannter Fehler',
  'canvas.retry': 'Erneut versuchen',
  'canvas.empty': 'Im Stammbaum ist noch niemand vorhanden. Fügen Sie die erste Person hinzu.',
  'boot.loading': 'Stammbaum wird geladen …',
  'boot.noTree': 'Sie haben noch keinen Stammbaum – wir öffnen die Einstellungen, damit Sie einen anlegen können.',
  'boot.failed': 'Der Stammbaum konnte nicht geladen werden. Bitte laden Sie die Seite neu oder versuchen Sie es später.',
  'toolbar.visibilityTitle': 'Sichtbarkeit des Stammbaums',
  'toolbar.showCousinsLong': 'Cousins und Cousinen anzeigen',
  'toolbar.showCousinsHint': 'Geschwister der Vorfahren mit ihren Kindern: Onkel, Tanten, Cousins und Cousinen.',

  // ── Общее ────────────────────────────────────────────────────────────
  'common.skipToContent': 'Zum Inhalt springen',
  'common.loading': 'Wird geladen…'
};
