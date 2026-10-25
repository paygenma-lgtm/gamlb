// ── I18N ──
const translations = {
  de: {
    "nav-tagline": "Genealogische Gemeinschaft",
    "nav-features": "Funktionen", "nav-how": "Wie es funktioniert",
    "nav-tech": "Technologie", "nav-forum": "Hauptseite",
      "dd-community-title": "Gemeinschaft", "dd-forum": "Forum", "dd-maps": "Geografische Karten", "dd-colonies": "Kolonien", "ht-dna-badge": "DNA-Test vorhanden", "ht-dna-short": "DNA", "ht-tip-print": "Stammbaum drucken", "ht-root-set": "Zur Hauptperson machen", "ht-collapse-tip": "Vorfahren ausblenden", "ht-expand-tip": "Vorfahren einblenden", "ht-root-current": "Hauptperson des Stammbaums", "ht-root-done": "Hauptperson geändert", "ht-root-failed": "Hauptperson konnte nicht geändert werden", "dd-blog": "Blog", "dd-events": "Veranstaltungen",
      "dd-archive-title": "Archiv", "dd-archive-db": "Archivdatenbank", "dd-archive-church": "Kirchenscans", "dd-archive-family": "Familienlisten", "dd-archive-household": "Haushaltslisten", "dd-archive-photoarchive": "Fotoarchiv",
      "dd-dna-title": "DNA", "dd-dna-analysis": "DNA-Analyse", "dd-dna-overview": "DNA-Übersicht", "dd-dna-matches": "DNA-Übereinstimmungen", "dd-dna-ydna": "Y-DNA", "dd-dna-manage": "DNA-Kits verwalten",
      "dd-search-title": "Forschung", "dd-search-all": "Suche in allen Einträgen", "dd-search-vitals": "Geburts-, Heirats- und Sterberegister", "dd-search-census": "Volkszählungsaufzeichnungen", "dd-search-trees": "Stammbäume", "dd-search-news": "Zeitungen", "dd-search-immigration": "Einwanderungsaufzeichnungen", 
    "dd-tree-title": "Stammbaum", "dd-tree-mytree": "Mein Stammbaum", "dd-tree-photos": "Meine Fotos", "dd-tree-gedcom": "GEDCOM importieren/exportieren", "dd-tree-timeline": "Chronologie", "dd-tree-map": "Familienkarte", "dd-tree-backup": "Datensicherung", "dd-tree-manage": "Verwaltung", "dd-tree-sources": "Quellen", "dd-tree-relations": "Beziehungen", "dd-tree-events": "Familienereignisse", "dd-tree-stats": "Familienstatistik", "dd-tree-invite": "Familie einladen", "dd-tree-members": "Mitglieder", "nav-tree": "Stammbaum", "nav-analysis": "Analyse", "dd-analysis-title": "Analyse", "nav-archive": "Archiv", "nav-dna": "DNA", "nav-search": "Forschung",
    "nav-login": "Anmelden", "nav-register": "Registrieren", "nav-cabinet": "Konto",
    "ht-eyebrow": "Mein Stammbaum",
    "ht-reset": "Fokus zurücksetzen",
    "ht-name-ph": "Zum Beispiel: Familie Martens",
    "ht-create-btn": "Stammbaum erstellen",
    "ht-creating": "Wird erstellt…",
    "ht-name-required": "Bitte einen Namen eingeben.",
    "ht-create-error": "Der Stammbaum konnte nicht erstellt werden.",
    "ht-open": "Editor öffnen →",
    "ht-loading": "Stammbaum wird geladen…",
    "ht-people-count-label": "Personen im Stammbaum",
    "ht-tip-tree": "Familienstammbaum", "ht-tip-invite": "Familie einladen", "ht-tip-appearance": "Erscheinungsbild", "ht-tip-persons": "Personenliste", "ht-tip-editor": "Editor öffnen", "ht-tip-settings": "Einstellungen",
    "ht-tpl-heading": "Kartenvorlage", "ht-tpl-compact": "Kompakt", "ht-tpl-standard": "Standard", "ht-tpl-detailed": "Ausführlich", "ht-tpl-round": "Rund",
    "ht-set-heading": "Kartenanzeige", "ht-set-ghosts": "Hinzufügen-Schaltflächen anzeigen", "ht-set-edit": "Bearbeiten-Symbol anzeigen", "ht-set-years": "Lebensjahre anzeigen", "ht-set-place": "Geburtsort anzeigen", "ht-set-dim": "Verstorbene abblenden", "ht-set-progress": "Vollständigkeit anzeigen", "ht-set-reset": "Auf Standard zurücksetzen",
    "ht-tpl-born": "Geboren", "ht-tpl-died": "Gestorben", "ht-tpl-maiden-prefix": "geb.",
    "ht-gen-heading": "Generationen unter/über der Hauptperson", "ht-gen-cousins": "Cousins und Cousins zweiten Grades anzeigen",
    "ht-inv-heading": "Lesezugriff per E-Mail", "ht-inv-hint": "Nur für bereits bei GAMLB registrierte Nutzer — ohne Bearbeitungsrecht.",
    "ht-inv-placeholder": "email@beispiel.de", "ht-inv-send": "Zugriff geben", "ht-inv-revoke": "Entfernen",
    "ht-inv-sent": "Zugriff gewährt.", "ht-inv-notfound": "Kein Nutzer mit dieser E-Mail gefunden.", "ht-inv-self": "Sie können sich nicht selbst hinzufügen.", "ht-inv-error": "Fehler. Versuchen Sie es erneut.",
    "ht-plist-title": "Personenliste", "ht-plist-kinship": "Nach Verwandtschaft", "ht-plist-alpha": "Alphabetisch", "ht-plist-back": "Zurück zum Stammbaum",
    "ht-search-placeholder": "Person suchen…", "ht-search-notfound": "Niemand gefunden",
    "ht-empty": "Im Stammbaum sind noch keine Personen. Öffnen Sie den Editor, um die erste Person hinzuzufügen.",
    "ht-notree": "Sie haben noch keinen Stammbaum. Öffnen Sie den Editor, um einen anzulegen.",
    "ht-error": "Der Stammbaum konnte nicht geladen werden.",
    "ht-noname": "Ohne Namen",
    "ht-private": "<Privat>",
    "tariffs-title": "Tarife",
    "tariff1-name": "Free", "tariff1-desc": "100 Personen im Familienstammbaum · Forum · Suche",
    "tariff2-name": "Pro", "tariff2-desc": "500 Personen im Familienstammbaum · Forum · Suche · Archivansicht",
    "tariff3-name": "Max", "tariff3-desc": "Unbegrenzt · alle Funktionen",
    "stat-members": "Mitglieder", "stat-docs": "Dokumente", "stat-ocr": "OCR-Genauigkeit", "stat-countries": "Länder",
    "feat-tag": "Funktionen", "feat-title": "Alles für Ihre Familienforschung",
    "feat-desc": "Von der Dokumentenanalyse bis zur DNA-Auswertung — GAMLB bietet Ihnen alle Werkzeuge an einem Ort.",
    "f1-title": "Stammbaum-Builder", "f1-desc": "Erstellen Sie interaktive Stammbäume mit unbegrenzten Generationen, Fotos und Dokumenten. Import/Export in GEDCOM-Format.",
    "f2-title": "OCR & HTR", "f2-desc": "Digitalisieren Sie alte Handschriften und Dokumente automatisch. Unsere KI erkennt historische Schriften aus dem 17.–20. Jahrhundert.",
    "f3-title": "KI-Assistent", "f3-desc": "Lassen Sie unsere KI Zusammenhänge finden, Dokumente analysieren und Forschungsstrategien vorschlagen.",
    "f4-title": "DNA-Analyse", "f4-desc": "Laden Sie Ihre DNA-Rohdaten hoch und finden Sie genetische Verwandte. Ethnizitätsschätzungen und Haplogruppen-Analyse.",
    "f5-title": "Archiv-Datenbank", "f5-desc": "Zugriff auf Millionen digitalisierter Kirchenbücher, Standesamtsakten und historischer Dokumente.",
    "f6-title": "Community-Forum", "f6-desc": "Tauschen Sie sich mit Tausenden von Genealogen aus, stellen Sie Fragen und helfen Sie anderen.",
    "f7-title": "Intelligente Suche", "f7-desc": "Durchsuchen Sie die gesamte Datenbank nach Namen, Orten, Daten und Berufen — auch mit Namensvarianten.",
    "f8-title": "Geografische Karten", "f8-desc": "Verfolgen Sie die Migration Ihrer Familie auf interaktiven historischen Karten.",
    "how-tag": "Prozess", "how-title": "In 4 Schritten zur Familiengeschichte", "how-desc": "Einfach, schnell und ohne Vorkenntnisse loslegen.",
    "step1-title": "Registrieren", "step1-desc": "Erstellen Sie Ihr kostenloses Konto und wählen Sie Ihren Plan.",
    "step2-title": "Stammbaum anlegen", "step2-desc": "Beginnen Sie mit sich selbst und erweitern Sie den Baum Schritt für Schritt.",
    "step3-title": "Dokumente hochladen", "step3-desc": "Laden Sie Fotos und Dokumente hoch — unsere KI analysiert sie automatisch.",
    "step4-title": "Entdecken & Verbinden", "step4-desc": "Finden Sie Verwandte, entdecken Sie Dokumente und teilen Sie Ihre Geschichte.",
    "tech-tag": "Technologie", "tech-title": "Modernste Technologie für Ihre Forschung",
    "tech-p1": "Unsere KI-gestützte OCR/HTR-Engine erkennt historische Handschriften mit einer Genauigkeit von über 95%. Unterstützt werden Texte in mehr als 12 Sprachen.",
    "tech-p2": "Die DNA-Analyse vergleicht Ihre genetischen Daten mit einer weltweiten Datenbank.",
    "tech-dna-title": "DNA-Analyse", "tech-dna-desc": "Laden Sie Rohdaten von 23andMe, AncestryDNA oder MyHeritage hoch.",
    "forum-tag": "Community", "forum-title": "Aktuelle Diskussionen", "forum-desc": "Werden Sie Teil einer aktiven Gemeinschaft.",
    "fi1-title": "Kirchenbücher aus Russland — wo finde ich Digitalisate?", "fi1-info": "von Maria K. · vor 2 Stunden · Kategorie: Archive",
    "fi2-title": "HTR-Ergebnisse verbessern: Tipps & Tricks", "fi2-info": "von Hans B. · vor 5 Stunden · Kategorie: OCR/HTR",
    "fi3-title": "DNA-Match gefunden — wie weiter vorgehen?", "fi3-info": "von Anna S. · vor 1 Tag · Kategorie: DNA",
    "fi4-title": "GAMLB KI-Assistent: Erfahrungsberichte", "fi4-info": "von Peter L. · vor 2 Tagen · Kategorie: KI",
    "replies": "Antworten",
    "cta-title": "Beginnen Sie Ihre Reise in die Vergangenheit", "cta-desc": "Über 500.000 Genealogen vertrauen bereits auf GAMLB.", "cta-btn": "Jetzt kostenlos registrieren",
    "footer-legal": "Rechtliches", "footer-privacy": "Datenschutz", "footer-terms": "Nutzungsbedingungen", "footer-imprint": "Impressum", "footer-contact": "Kontakt",
    "footer-rights": "Alle Rechte vorbehalten",
    "modal-title": "Willkommen bei GAMLB", "modal-desc": "Entdecken Sie Ihre Familiengeschichte",
    "tab-login": "Anmelden", "tab-register": "Registrieren",
    "form-email": "E-Mail", "form-password": "Passwort", "form-name": "Vor- und Nachname",
    "form-login-btn": "Anmelden", "form-register-btn": "Kostenlos registrieren",
    "oauth-google": "Mit Google registrieren", "oauth-or": "oder",
    "reg-subscription-title": "Abonnement", "reg-subscription-note": "Wählen Sie einen Tarif, um die Registrierung fortzusetzen.",
    "reg-choose-plan": "Kein Tarif gewählt — zum Auswählen klicken", "form-register-continue-with": "Weiter mit",
    "ph-lastname": "Mustermann", "ph-firstname": "Max",
    "form-lastname": "Nachname", "form-firstname": "Vorname", "form-patronymic": "Vatersname", "form-address": "Wohnadresse", "form-optional": "optional",
    "form-forgot-link": "Passwort vergessen?", "back-to-login-link": "Zurück zur Anmeldung",
    "form-code": "Bestätigungscode", "form-new-password": "Neues Passwort (min. 8 Zeichen)",
    "verify-desc": "Wir haben einen Bestätigungscode an {email} gesendet.", "verify-submit-btn": "Bestätigen", "verify-resend-link": "Code erneut senden", "verify-resent": "Code erneut gesendet.",
    "forgot-desc": "Geben Sie Ihre E-Mail-Adresse ein — wir senden Ihnen einen Code zum Zurücksetzen des Passworts.", "forgot-submit-btn": "Code senden",
    "reset-desc": "Geben Sie den Code aus der E-Mail und Ihr neues Passwort ein.", "reset-submit-btn": "Passwort speichern", "reset-done": "Passwort geändert. Bitte melden Sie sich mit dem neuen Passwort an.",
    "err-email-password-required": "Bitte E-Mail und Passwort eingeben.", "err-invalid-credentials": "Falsche E-Mail oder Passwort.", "err-account-blocked": "Ihr Konto wurde gesperrt.",
    "err-invalid-input": "Ungültige Eingabe.", "err-network": "Netzwerkfehler. Ist der Server erreichbar?", "err-plan-required": "Bitte einen Tarif auswählen.",
    "err-lastname-required": "Bitte Nachname eingeben.", "err-firstname-required": "Bitte Vorname eingeben.", "err-patronymic-required": "Bitte Vatersname eingeben.",
    "err-address-required": "Bitte Adresse eingeben.", "err-email-required": "Bitte E-Mail eingeben.", "err-password-length": "Passwort muss mindestens 8 Zeichen haben.",
    "err-email-exists": "Diese E-Mail ist bereits registriert.", "err-code-format": "Der Code besteht aus 6 Ziffern.", "err-code-invalid": "Ungültiger oder abgelaufener Code.",
    "plan1-details": "100 Personen · Forum · Suche", "plan2-details": "500 Personen · Archiv · Export", "plan3-details": "Unbegrenzt · alle Funktionen",
    "profile-account": "Mein Konto", "profile-tree": "Stammbaum", "profile-stats": "Statistik", "profile-logout": "Abmelden",
    "dd-sec-tree": "Mein Stammbaum & Daten", "dd-i-tree": "Stammbaum", "dd-i-tree-desc": "Interaktives Familienschema",
    "dd-i-persons": "Personenliste", "dd-i-persons-desc": "Alle hinzugefügten Verwandten",
    "dd-i-photos": "Medienarchiv", "dd-i-photos-desc": "Fotos, Dokumente, Audio",
    "dd-i-sources": "Quellen", "dd-i-sources-desc": "Archivbelege und Links",
    "dd-sec-research": "Forschung & Suche", "dd-i-requests": "Meine Anfragen", "dd-i-requests-desc": "Suchverlauf",
    "dd-i-matches": "Übereinstimmungen", "dd-i-matches-desc": "Verwandte in anderen Stammbäumen",
    "dd-i-dna": "DNA-Tests", "dd-i-dna-desc": "Genetische Übereinstimmungen",
    "dd-sec-collab": "Zusammenarbeit", "dd-i-messages": "Nachrichten", "dd-i-messages-desc": "Chat mit Forschern", "nav-msg-empty": "Keine Nachrichten", "nav-msg-system": "System",
    "dd-i-access": "Zugriff auf den Stammbaum", "dd-i-access-desc": "Verwandte einladen",
    "dd-i-activity": "Aktivitäts-Feed", "dd-i-activity-desc": "Änderungsverlauf",
    "dd-sec-settings": "Einstellungen & Profil", "dd-i-profile": "Persönliche Daten", "dd-i-profile-desc": "Name, Kontakte, Abo",
    "dd-i-privacy": "Datenschutz", "dd-i-privacy-desc": "Sichtbarkeit für Verwandte",
    "dd-i-admin": "Verwaltung", "dd-i-admin-desc": "Benutzer, Stammbäume, Moderation",
    "dd-i-notifications": "Benachrichtigungen", "dd-i-notifications-desc": "Geburtstage und Übereinstimmungen",
    "dd-i-import": "Export/Import", "dd-i-import-desc": "GEDCOM-Format",
    "ht-cheatsheet": "Tastenkürzel", "ht-cheatsheet-title": "Tastenkürzel",
    "ht-cheatsheet-global": "Allgemein", "ht-cheatsheet-nav": "Navigation", "ht-cheatsheet-edit": "Bearbeiten", "ht-cheatsheet-add": "Hinzufügen",
    "ht-hk-esc": "Menü schließen / Auswahl aufheben", "ht-hk-zoom": "Vergrößern / verkleinern", "ht-hk-zoom-reset": "Zoom & Position zurücksetzen",
    "ht-hk-arrows": "Zur Nachbarkarte wechseln", "ht-hk-enter": "Editor öffnen", "ht-hk-space": "Ansicht zentrieren", "ht-hk-home": "Zur ersten Generation",
    "ht-hk-e": "Bearbeiten", "ht-hk-delete": "Löschen", "ht-hk-psbc": "Elternteil/Ehepartner(in)/Kind/Geschwister hinzufügen (bei ausgewählter Person)", "ht-hk-ctrld": "Duplizieren",
    "ht-hint-zoom-in": "Vergrößert", "ht-hint-zoom-out": "Verkleinert", "ht-hint-zoom-reset": "Zurückgesetzt", "ht-hint-center": "Zentriert", "ht-hint-home": "Erste Generation",
    "ht-hint-deleted": "Gelöscht", "ht-hint-duplicated": "Dupliziert — Beziehung wählen", "ht-hint-linked": "Verbindung hergestellt",
    "ht-hint-photo": "Foto hinzugefügt", "ht-hint-unlinked": "Verbindung entfernt", "ht-hint-saved": "Gespeichert",
    "ht-addrel-title": "Verwandte hinzufügen für", "ht-addrel-father": "Vater", "ht-addrel-mother": "Mutter", "ht-addrel-spouse": "Ehepartner(in)", "ht-addrel-son": "Sohn", "ht-addrel-daughter": "Tochter", "ht-addrel-brother": "Bruder", "ht-addrel-sister": "Schwester", "ht-addrel-partner2": "Weitere(r) Partner(in)", "ht-addrel-partner2-sub": "Ehefrau, Ex-Frau, Lebensgefährtin, …", "ht-ghost-close": "Schließen", "ht-sex-unknown": "Unbekannt", "acc-delete": "Konto löschen", "form-optional": "(optional)",
    "ht-relpick-title": "Beziehung festlegen", "ht-relpick-parent": "ist Elternteil von", "ht-relpick-spouse": "ist Ehepartner(in) von", "ht-relpick-child": "ist Kind von", "ht-relpick-sibling": "ist Geschwister von",
    "ht-ctx-edit": "Bearbeiten", "ht-ctx-add-father": "Vater hinzufügen", "ht-ctx-add-mother": "Mutter hinzufügen", "ht-ctx-add-spouse": "Ehepartner(in) hinzufügen", "ht-ctx-add-son": "Sohn hinzufügen", "ht-ctx-add-daughter": "Tochter hinzufügen", "ht-ctx-add-brother": "Bruder hinzufügen", "ht-ctx-add-sister": "Schwester hinzufügen",
    "ht-ctx-delete": "Löschen", "ht-ctx-photo": "Foto hinzufügen", "ht-ctx-invite": "Einladen", "ht-ctx-records": "Archivdatensätze", "ht-ctx-matches": "Übereinstimmungen", "ht-soon": "bald",
    "ht-edit-title": "Person bearbeiten", "ht-f-firstname": "Vorname", "ht-f-patronymic": "Vatersname", "ht-f-lastname": "Nachname", "ht-f-sex": "Geschlecht", "ht-sex-male": "Männlich", "ht-sex-female": "Weiblich", "ht-f-birthdate": "Geburtsdatum", "ht-f-birthplace": "Geburtsort", "ht-f-deathdate": "Sterbedatum", "ht-f-deathplace": "Sterbeort", "ht-living-status": "Status", "ht-living-alive": "Lebt", "ht-living-deceased": "Verstorben", "ht-date-exact": "Genau", "ht-date-approx": "Ungefähr", "ht-marriage-date": "Datum der Hochzeit", "ht-marriage-place": "Ort der Hochzeit", "ht-marriage-status-none": "Nicht angegeben", "ht-marriage-status-married": "Verheiratet", "ht-marriage-status-divorced": "Geschieden", "ht-marriage-status-widowed": "Verwitwet",
    "ht-v-name": "Bitte einen Namen eingeben.", "ht-b-cancel": "Abbrechen", "ht-b-save": "Speichern", "ht-b-create": "Profil erstellen", "ht-b-saving": "Wird gespeichert…",
    "ht-b-edit": "Bearbeiten", "ht-b-photo": "Foto hinzufügen", "ht-b-crop-photo": "Zuschneiden", "ht-crop-title": "Foto zuschneiden", "ht-crop-hint": "Ziehen zum Verschieben, Regler zum Zoomen.", "ht-b-delete": "Löschen",
    "ht-rel-parents": "Eltern", "ht-rel-children": "Kinder", "ht-rel-spouses": "Ehepartner", "ht-rel-siblings": "Geschwister", "ht-rel-none": "Noch keine Verbindungen",
    "ht-c-person": "Diese Person wirklich löschen?", "ht-c-relationship": "Diese Verbindung entfernen?", "ht-x-error": "Fehler: "
  },
  ru: {
    "nav-tagline": "Генеалогическое сообщество",
    "nav-features": "Функции", "nav-how": "Как это работает",
    "nav-tech": "Технологии", "nav-forum": "Главное",
      "dd-community-title": "Сообщество", "dd-forum": "Форум сообщества", "dd-maps": "Географические карты", "dd-colonies": "Колонии", "ht-dna-badge": "Есть ДНК-тест", "ht-dna-short": "ДНК", "ht-tip-print": "Печать древа", "ht-root-set": "Сделать главным лицом", "ht-collapse-tip": "Свернуть предков", "ht-expand-tip": "Развернуть предков", "ht-root-current": "Главное лицо древа", "ht-root-done": "Главное лицо изменено", "ht-root-failed": "Не удалось изменить главное лицо", "dd-blog": "Блог", "dd-events": "События",
      "dd-archive-title": "Архив", "dd-archive-db": "База данных архивов", "dd-archive-church": "Церковные сканы", "dd-archive-family": "Посемейные списки", "dd-archive-household": "Похозяйственные списки", "dd-archive-photoarchive": "Фото Архив",
      "dd-dna-title": "ДНК", "dd-dna-analysis": "Анализ ДНК", "dd-dna-overview": "Обзор ДНК", "dd-dna-matches": "Совпадения ДНК", "dd-dna-ydna": "Y-ДНК", "dd-dna-manage": "Управление наборами ДНК",
      "dd-search-title": "Поиск", "dd-search-all": "Поиск по всем записям", "dd-search-vitals": "Реестры рождения, браков и смерти", "dd-search-census": "Записи переписи населения", "dd-search-trees": "Генеалогические деревья", "dd-search-news": "Газеты", "dd-search-immigration": "Записи об иммиграции", 
    "dd-tree-title": "Древо Семьи", "dd-tree-mytree": "Моё древо", "dd-tree-photos": "Мои фото", "dd-tree-gedcom": "Импорт/Экспорт GEDCOM", "dd-tree-timeline": "Хронология", "dd-tree-map": "Семейная карта", "dd-tree-backup": "Резервная копия", "dd-tree-manage": "Управление", "dd-tree-sources": "Источники", "dd-tree-relations": "Отношения", "dd-tree-events": "Семейные события", "dd-tree-stats": "Семейная статистика", "dd-tree-invite": "Пригласить семью", "dd-tree-members": "Участники", "nav-tree": "Древо", "nav-analysis": "Анализ", "dd-analysis-title": "Анализ", "nav-archive": "Архив", "nav-dna": "ДНК", "nav-search": "Поиск",
    "nav-login": "Войти", "nav-register": "Регистрация", "nav-cabinet": "Кабинет", "top-functions": "ФУНКЦИИ",
    "ht-eyebrow": "Моё древо",
    "ht-reset": "Сбросить фокус",
    "ht-name-ph": "Например: Семья Мартенс",
    "ht-create-btn": "Создать древо",
    "ht-creating": "Создаём…",
    "ht-name-required": "Введите название.",
    "ht-create-error": "Не удалось создать древо.",
    "ht-open": "Открыть редактор →",
    "ht-loading": "Загрузка дерева…",
    "ht-people-count-label": "человек в дереве",
    "ht-tip-tree": "Семейное древо", "ht-tip-invite": "Пригласить семью", "ht-tip-appearance": "Внешний вид", "ht-tip-persons": "Список персон", "ht-tip-editor": "Открыть редактор", "ht-tip-settings": "Настройки",
    "ht-tpl-heading": "Шаблон карточки", "ht-tpl-compact": "Компактная", "ht-tpl-standard": "Стандартная", "ht-tpl-detailed": "Подробная", "ht-tpl-round": "Круглая",
    "ht-set-heading": "Отображение карточки", "ht-set-ghosts": "Показывать кнопки «Добавить»", "ht-set-edit": "Показывать значок «Редактировать»", "ht-set-years": "Показывать годы жизни", "ht-set-place": "Показывать место рождения", "ht-set-dim": "Приглушать карточки умерших", "ht-set-progress": "Показывать заполненность карточки", "ht-set-reset": "Восстановить по умолчанию",
    "ht-tpl-born": "Родился(-ась)", "ht-tpl-died": "Умер(ла)", "ht-tpl-maiden-prefix": "урожд.",
    "ht-gen-heading": "Поколения ниже/выше основной персоны", "ht-gen-cousins": "Показать двоюродную и троюродную родню",
    "ht-inv-heading": "Доступ на просмотр по email", "ht-inv-hint": "Только для уже зарегистрированных на GAMLB — без права редактирования.",
    "ht-inv-placeholder": "email@example.com", "ht-inv-send": "Дать доступ", "ht-inv-revoke": "Убрать",
    "ht-inv-sent": "Доступ выдан.", "ht-inv-notfound": "Пользователь с таким email не найден.", "ht-inv-self": "Нельзя выдать доступ самому себе.", "ht-inv-error": "Ошибка. Попробуйте ещё раз.",
    "ht-plist-title": "Список персон", "ht-plist-kinship": "По родству", "ht-plist-alpha": "По алфавиту", "ht-plist-back": "Назад к дереву",
    "ht-search-placeholder": "Поиск персоны…", "ht-search-notfound": "Никто не найден",
    "ht-empty": "В дереве пока нет людей. Откройте редактор, чтобы добавить первого человека.",
    "ht-notree": "У вас пока нет дерева. Откройте редактор, чтобы создать его.",
    "ht-error": "Не удалось загрузить дерево.",
    "ht-noname": "Без имени",
    "ht-private": "<Скрыто>",
    "tariffs-title": "Тарифы",
    "tariff1-name": "Free", "tariff1-desc": "100 человек в семейном древе · форум · поиск",
    "tariff2-name": "Pro", "tariff2-desc": "500 человек в семейном древе · форум · поиск · просмотр архива",
    "tariff3-name": "Max", "tariff3-desc": "Без ограничений · все функции",
    "stat-members": "Участников", "stat-docs": "Документов", "stat-ocr": "Точность OCR", "stat-countries": "Стран",
    "feat-tag": "Функции", "feat-title": "Всё для вашего генеалогического исследования",
    "feat-desc": "От анализа документов до расшифровки ДНК — GAMLB предоставляет все инструменты в одном месте.",
    "f1-title": "Конструктор родословного дерева", "f1-desc": "Создавайте интерактивные деревья с неограниченным числом поколений, фотографиями и документами. Импорт/экспорт в формате GEDCOM.",
    "f2-title": "OCR и HTR", "f2-desc": "Автоматическая оцифровка старых рукописей и документов. ИИ распознаёт исторические тексты XVII–XX веков.",
    "f3-title": "ИИ-ассистент", "f3-desc": "Позвольте ИИ находить связи, анализировать документы и предлагать стратегии исследования вашей семейной истории.",
    "f4-title": "Анализ ДНК", "f4-desc": "Загрузите сырые данные ДНК и найдите генетических родственников. Оценка этнического происхождения и гаплогрупп.",
    "f5-title": "База данных архивов", "f5-desc": "Доступ к миллионам оцифрованных церковных книг, актов гражданского состояния и исторических документов.",
    "f6-title": "Форум сообщества", "f6-desc": "Общайтесь с тысячами генеалогов, задавайте вопросы и помогайте другим в исследованиях.",
    "f7-title": "Умный поиск", "f7-desc": "Поиск по базе данных по именам, местам, датам и профессиям — с учётом вариантов написания.",
    "f8-title": "Географические карты", "f8-desc": "Отслеживайте миграцию вашей семьи на интерактивных исторических картах.",
    "how-tag": "Процесс", "how-title": "4 шага к истории вашей семьи", "how-desc": "Просто, быстро и без специальных знаний.",
    "step1-title": "Регистрация", "step1-desc": "Создайте бесплатный аккаунт и выберите тариф.",
    "step2-title": "Создание дерева", "step2-desc": "Начните с себя и расширяйте дерево шаг за шагом.",
    "step3-title": "Загрузка документов", "step3-desc": "Загружайте фото и документы — ИИ анализирует их автоматически.",
    "step4-title": "Открывайте и соединяйте", "step4-desc": "Находите родственников, открывайте документы и делитесь своей историей.",
    "tech-tag": "Технологии", "tech-title": "Передовые технологии для ваших исследований",
    "tech-p1": "Наш OCR/HTR-движок на основе ИИ распознаёт исторические рукописи с точностью более 95%. Поддерживаются тексты на 12+ языках.",
    "tech-p2": "Анализ ДНК сравнивает ваши генетические данные с мировой базой данных для идентификации родственных семей.",
    "tech-dna-title": "Анализ ДНК", "tech-dna-desc": "Загрузите сырые данные с 23andMe, AncestryDNA или MyHeritage.",
    "forum-tag": "Сообщество", "forum-title": "Актуальные обсуждения", "forum-desc": "Станьте частью активного сообщества генеалогов.",
    "fi1-title": "Церковные книги из России — где найти оцифровки?", "fi1-info": "от Марии К. · 2 часа назад · Категория: Архивы",
    "fi2-title": "Улучшение результатов HTR: советы и хитрости", "fi2-info": "от Ганса Б. · 5 часов назад · Категория: OCR/HTR",
    "fi3-title": "Найдено совпадение ДНК — что дальше?", "fi3-info": "от Анны С. · 1 день назад · Категория: ДНК",
    "fi4-title": "ИИ-ассистент GAMLB: отзывы пользователей", "fi4-info": "от Петра Л. · 2 дня назад · Категория: ИИ",
    "replies": "Ответов",
    "cta-title": "Начните путешествие в прошлое", "cta-desc": "Более 500 000 генеалогов уже доверяют GAMLB.", "cta-btn": "Зарегистрироваться бесплатно",
    "footer-legal": "Юридическое", "footer-privacy": "Конфиденциальность", "footer-terms": "Условия пользования", "footer-imprint": "Выходные данные", "footer-contact": "Контакты",
    "footer-rights": "Все права защищены",
    "modal-title": "Добро пожаловать в GAMLB", "modal-desc": "Откройте историю вашей семьи",
    "tab-login": "Войти", "tab-register": "Регистрация",
    "form-email": "E-Mail", "form-password": "Пароль", "form-name": "Имя и фамилия",
    "form-login-btn": "Войти", "form-register-btn": "Зарегистрироваться бесплатно",
    "oauth-google": "Регистрация через Google", "oauth-or": "или",
    "reg-subscription-title": "Подписка", "reg-subscription-note": "Выберите тариф, чтобы продолжить регистрацию.",
    "reg-choose-plan": "Тариф не выбран — нажмите, чтобы выбрать", "form-register-continue-with": "Продолжить с",
    "ph-lastname": "Иванов", "ph-firstname": "Иван",
    "form-lastname": "Фамилия", "form-firstname": "Имя", "form-patronymic": "Отчество", "form-address": "Адрес проживания", "form-optional": "необязательно",
    "form-forgot-link": "Забыли пароль?", "back-to-login-link": "Назад ко входу",
    "form-code": "Код подтверждения", "form-new-password": "Новый пароль (мин. 8 символов)",
    "verify-desc": "Мы отправили код подтверждения на {email}.", "verify-submit-btn": "Подтвердить", "verify-resend-link": "Отправить код повторно", "verify-resent": "Код отправлен повторно.",
    "forgot-desc": "Введите адрес электронной почты — мы вышлем код для сброса пароля.", "forgot-submit-btn": "Отправить код",
    "reset-desc": "Введите код из письма и новый пароль.", "reset-submit-btn": "Сохранить пароль", "reset-done": "Пароль изменён. Войдите с новым паролем.",
    "err-email-password-required": "Введите email и пароль.", "err-invalid-credentials": "Неверный email или пароль.", "err-account-blocked": "Ваш аккаунт заблокирован.",
    "err-invalid-input": "Некорректные данные.", "err-network": "Ошибка сети. Сервер доступен?", "err-plan-required": "Выберите тариф.",
    "err-lastname-required": "Введите фамилию.", "err-firstname-required": "Введите имя.", "err-patronymic-required": "Введите отчество.",
    "err-address-required": "Введите адрес проживания.", "err-email-required": "Введите email.", "err-password-length": "Пароль должен быть не короче 8 символов.",
    "err-email-exists": "Этот email уже зарегистрирован.", "err-code-format": "Код состоит из 6 цифр.", "err-code-invalid": "Неверный или истёкший код.",
    "plan1-details": "100 персон · Форум · Поиск", "plan2-details": "500 персон · Архив · Экспорт", "plan3-details": "Без ограничений · все функции",
    "profile-account": "Мой аккаунт", "profile-tree": "Родословное дерево", "profile-stats": "Статистика", "profile-logout": "Выйти",
    "dd-sec-tree": "Моё древо и данные", "dd-i-tree": "Древо", "dd-i-tree-desc": "Интерактивная схема рода",
    "dd-i-persons": "Список персон", "dd-i-persons-desc": "Все добавленные родственники",
    "dd-i-photos": "Медиаархив", "dd-i-photos-desc": "Фото, документы, аудио",
    "dd-i-sources": "Источники", "dd-i-sources-desc": "Архивные справки и ссылки",
    "dd-sec-research": "Исследования и поиск", "dd-i-requests": "Мои запросы", "dd-i-requests-desc": "История поисковых запросов",
    "dd-i-matches": "Совпадения", "dd-i-matches-desc": "Родственники в других древах",
    "dd-i-dna": "ДНК-тесты", "dd-i-dna-desc": "Генетические совпадения",
    "dd-sec-collab": "Совместная работа", "dd-i-messages": "Сообщения", "dd-i-messages-desc": "Чат с исследователями", "nav-msg-empty": "Нет сообщений", "nav-msg-system": "Система",
    "dd-i-access": "Доступ к древу", "dd-i-access-desc": "Приглашение родственников",
    "dd-i-activity": "Лента обновлений", "dd-i-activity-desc": "История изменений",
    "dd-sec-settings": "Настройки и профиль", "dd-i-profile": "Личные данные", "dd-i-profile-desc": "Имя, контакты, подписка",
    "dd-i-privacy": "Приватность", "dd-i-privacy-desc": "Видимость родственников",
    "dd-i-admin": "Администрирование", "dd-i-admin-desc": "Пользователи, деревья, модерация",
    "dd-i-notifications": "Уведомления", "dd-i-notifications-desc": "Дни рождения и совпадения",
    "dd-i-import": "Экспорт/Импорт", "dd-i-import-desc": "Формат GEDCOM",
    "ht-cheatsheet": "Горячие клавиши", "ht-cheatsheet-title": "Горячие клавиши",
    "ht-cheatsheet-global": "Общие", "ht-cheatsheet-nav": "Навигация", "ht-cheatsheet-edit": "Редактирование", "ht-cheatsheet-add": "Добавление",
    "ht-hk-esc": "Закрыть меню / снять выделение", "ht-hk-zoom": "Приблизить / отдалить", "ht-hk-zoom-reset": "Сбросить масштаб и позицию",
    "ht-hk-arrows": "Перейти к соседней карточке", "ht-hk-enter": "Открыть редактор", "ht-hk-space": "Центрировать вид", "ht-hk-home": "К первому поколению",
    "ht-hk-e": "Редактировать", "ht-hk-delete": "Удалить", "ht-hk-psbc": "Добавить родителя/супруга/ребёнка/брата-сестру (когда выбран человек)", "ht-hk-ctrld": "Дублировать",
    "ht-hint-zoom-in": "Приближено", "ht-hint-zoom-out": "Отдалено", "ht-hint-zoom-reset": "Сброшено", "ht-hint-center": "Центрировано", "ht-hint-home": "Первое поколение",
    "ht-hint-deleted": "Удалено", "ht-hint-duplicated": "Продублировано — укажите связь", "ht-hint-linked": "Связь создана",
    "ht-hint-photo": "Фото добавлено", "ht-hint-unlinked": "Связь удалена", "ht-hint-saved": "Сохранено",
    "ht-addrel-title": "Добавить родственника для", "ht-addrel-father": "Отец", "ht-addrel-mother": "Мать", "ht-addrel-spouse": "Супруг(а)", "ht-addrel-son": "Сын", "ht-addrel-daughter": "Дочь", "ht-addrel-brother": "Брат", "ht-addrel-sister": "Сестра", "ht-addrel-partner2": "Добавить другого партнёра", "ht-addrel-partner2-sub": "Жена, бывшая жена, гражданская жена, …", "ht-ghost-close": "Закрыть", "ht-sex-unknown": "Неизвестно", "acc-delete": "Удалить аккаунт", "form-optional": "(необязательно)",
    "ht-relpick-title": "Укажите связь", "ht-relpick-parent": "является родителем для", "ht-relpick-spouse": "является супругом(ой) для", "ht-relpick-child": "является ребёнком для", "ht-relpick-sibling": "является братом/сестрой для",
    "ht-ctx-edit": "Редактировать", "ht-ctx-add-father": "Добавить отца", "ht-ctx-add-mother": "Добавить мать", "ht-ctx-add-spouse": "Добавить супруга(у)", "ht-ctx-add-son": "Добавить сына", "ht-ctx-add-daughter": "Добавить дочь", "ht-ctx-add-brother": "Добавить брата", "ht-ctx-add-sister": "Добавить сестру",
    "ht-ctx-delete": "Удалить", "ht-ctx-photo": "Добавить фото", "ht-ctx-invite": "Пригласить", "ht-ctx-records": "Архивные записи", "ht-ctx-matches": "Совпадения", "ht-soon": "скоро",
    "ht-edit-title": "Редактировать человека", "ht-f-firstname": "Имя", "ht-f-patronymic": "Отчество", "ht-f-lastname": "Фамилия", "ht-f-sex": "Пол", "ht-sex-male": "Муж", "ht-sex-female": "Жен", "ht-f-birthdate": "Дата рождения", "ht-f-birthplace": "Место рождения", "ht-f-deathdate": "Дата смерти", "ht-f-deathplace": "Место смерти", "ht-living-status": "Статус", "ht-living-alive": "Жив", "ht-living-deceased": "Умер", "ht-date-exact": "Точно", "ht-date-approx": "Приблизительно", "ht-marriage-date": "Дата свадьбы", "ht-marriage-place": "Место свадьбы", "ht-marriage-status-none": "Не указано", "ht-marriage-status-married": "Женаты", "ht-marriage-status-divorced": "Разведены", "ht-marriage-status-widowed": "Вдовец/вдова",
    "ht-v-name": "Введите имя.", "ht-b-cancel": "Отмена", "ht-b-save": "Сохранить", "ht-b-create": "Создать профиль", "ht-b-saving": "Сохраняем…",
    "ht-b-edit": "Редактировать", "ht-b-photo": "Добавить фото", "ht-b-crop-photo": "Кадрировать", "ht-crop-title": "Кадрирование фото", "ht-crop-hint": "Перетаскивайте, чтобы сдвинуть, кнопками — масштаб.", "ht-b-delete": "Удалить",
    "ht-rel-parents": "Родители", "ht-rel-children": "Дети", "ht-rel-spouses": "Супруги", "ht-rel-siblings": "Братья/сёстры", "ht-rel-none": "Связей пока нет",
    "ht-c-person": "Удалить этого человека?", "ht-c-relationship": "Удалить эту связь?", "ht-x-error": "Ошибка: "
  },
  en: {
    "nav-tagline": "Genealogical Community",
    "nav-features": "Features", "nav-how": "How It Works",
    "nav-tech": "Technology", "nav-forum": "Main",
      "dd-community-title": "Community", "dd-forum": "Community Forum", "dd-maps": "Geographic Maps", "dd-colonies": "Colonies", "ht-dna-badge": "DNA test available", "ht-dna-short": "DNA", "ht-tip-print": "Print tree", "ht-root-set": "Make main person", "ht-collapse-tip": "Collapse ancestors", "ht-expand-tip": "Expand ancestors", "ht-root-current": "Main person of the tree", "ht-root-done": "Main person changed", "ht-root-failed": "Could not change the main person", "dd-blog": "Blog", "dd-events": "Events",
      "dd-archive-title": "Archive", "dd-archive-db": "Archive Database", "dd-archive-church": "Church Scans", "dd-archive-family": "Family Lists", "dd-archive-household": "Household Lists", "dd-archive-photoarchive": "Photo Archive",
      "dd-dna-title": "DNA", "dd-dna-analysis": "DNA Analysis", "dd-dna-overview": "DNA Overview", "dd-dna-matches": "DNA Matches", "dd-dna-ydna": "Y-DNA", "dd-dna-manage": "Manage DNA kits",
      "dd-search-title": "Research", "dd-search-all": "Search All Records", "dd-search-vitals": "Birth, Marriage & Death Registers", "dd-search-census": "Census Records", "dd-search-trees": "Family Trees", "dd-search-news": "Newspapers", "dd-search-immigration": "Immigration Records", 
    "dd-tree-title": "Family Tree", "dd-tree-mytree": "My Tree", "dd-tree-photos": "My Photos", "dd-tree-gedcom": "Import/Export GEDCOM", "dd-tree-timeline": "Timeline", "dd-tree-map": "Family Map", "dd-tree-backup": "Backup", "dd-tree-manage": "Manage", "dd-tree-sources": "Sources", "dd-tree-relations": "Relationships", "dd-tree-events": "Family Events", "dd-tree-stats": "Family Statistics", "dd-tree-invite": "Invite Family", "dd-tree-members": "Members", "nav-tree": "Tree", "nav-analysis": "Analysis", "dd-analysis-title": "Analysis", "nav-archive": "Archive", "nav-dna": "DNA", "nav-search": "Research",
    "nav-login": "Sign In", "nav-register": "Sign Up", "nav-cabinet": "Account", "top-functions": "FUNCTIONS",
    "ht-eyebrow": "My tree",
    "ht-reset": "Reset focus",
    "ht-name-ph": "For example: The Martens Family",
    "ht-create-btn": "Create tree",
    "ht-creating": "Creating…",
    "ht-name-required": "Please enter a name.",
    "ht-create-error": "The tree could not be created.",
    "ht-open": "Open editor →",
    "ht-loading": "Loading the tree…",
    "ht-people-count-label": "people in the tree",
    "ht-tip-tree": "Family tree", "ht-tip-invite": "Invite family", "ht-tip-appearance": "Appearance", "ht-tip-persons": "Person list", "ht-tip-editor": "Open editor", "ht-tip-settings": "Settings",
    "ht-tpl-heading": "Card template", "ht-tpl-compact": "Compact", "ht-tpl-standard": "Standard", "ht-tpl-detailed": "Detailed", "ht-tpl-round": "Round",
    "ht-set-heading": "Card display", "ht-set-ghosts": "Show \"Add\" buttons", "ht-set-edit": "Show \"Edit\" icon", "ht-set-years": "Show life years", "ht-set-place": "Show birthplace", "ht-set-dim": "Dim deceased cards", "ht-set-progress": "Show completeness bar", "ht-set-reset": "Restore defaults",
    "ht-tpl-born": "Born", "ht-tpl-died": "Died", "ht-tpl-maiden-prefix": "née",
    "ht-gen-heading": "Generations below/above the main person", "ht-gen-cousins": "Show cousins and second cousins",
    "ht-inv-heading": "View access by email", "ht-inv-hint": "Registered GAMLB users only — no editing rights.",
    "ht-inv-placeholder": "email@example.com", "ht-inv-send": "Grant access", "ht-inv-revoke": "Remove",
    "ht-inv-sent": "Access granted.", "ht-inv-notfound": "No user found with that email.", "ht-inv-self": "You can't grant access to yourself.", "ht-inv-error": "Something went wrong. Try again.",
    "ht-plist-title": "Person list", "ht-plist-kinship": "By kinship", "ht-plist-alpha": "Alphabetically", "ht-plist-back": "Back to tree",
    "ht-search-placeholder": "Search person…", "ht-search-notfound": "No one found",
    "ht-empty": "There are no people in the tree yet. Open the editor to add the first person.",
    "ht-notree": "You do not have a tree yet. Open the editor to create one.",
    "ht-error": "The tree could not be loaded.",
    "ht-noname": "Unnamed",
    "ht-private": "<Private>",
    "tariffs-title": "Plans",
    "tariff1-name": "Free", "tariff1-desc": "100 people in the family tree · forum · search",
    "tariff2-name": "Pro", "tariff2-desc": "500 people in the family tree · forum · search · archive view",
    "tariff3-name": "Max", "tariff3-desc": "Unlimited · all features",
    "stat-members": "Members", "stat-docs": "Documents", "stat-ocr": "OCR Accuracy", "stat-countries": "Countries",
    "feat-tag": "Features", "feat-title": "Everything for Your Family Research",
    "feat-desc": "From document analysis to DNA evaluation — GAMLB provides all tools in one place.",
    "f1-title": "Family Tree Builder", "f1-desc": "Create interactive family trees with unlimited generations, photos and documents. Import/export in GEDCOM format.",
    "f2-title": "OCR & HTR", "f2-desc": "Automatically digitise old handwriting and documents. Our AI recognises historical scripts from the 17th–20th centuries.",
    "f3-title": "AI Assistant", "f3-desc": "Let our AI find connections, analyse documents and suggest research strategies for your family history.",
    "f4-title": "DNA Analysis", "f4-desc": "Upload your raw DNA data and find genetic relatives. Ethnicity estimates and haplogroup analysis.",
    "f5-title": "Archive Database", "f5-desc": "Access millions of digitised parish records, civil registration records and historical documents.",
    "f6-title": "Community Forum", "f6-desc": "Connect with thousands of genealogists, ask questions and help others with their research.",
    "f7-title": "Smart Search", "f7-desc": "Search the entire database by names, places, dates and professions — including name variants.",
    "f8-title": "Geographic Maps", "f8-desc": "Track your family's migration on interactive historical maps through the centuries.",
    "how-tag": "Process", "how-title": "4 Steps to Your Family History", "how-desc": "Simple, fast and no prior knowledge required.",
    "step1-title": "Register", "step1-desc": "Create your free account and choose your plan.",
    "step2-title": "Create Tree", "step2-desc": "Start with yourself and expand the tree step by step.",
    "step3-title": "Upload Documents", "step3-desc": "Upload photos and documents — our AI analyses them automatically.",
    "step4-title": "Discover & Connect", "step4-desc": "Find relatives, discover documents and share your story.",
    "tech-tag": "Technology", "tech-title": "State-of-the-Art Technology for Your Research",
    "tech-p1": "Our AI-powered OCR/HTR engine recognises historical handwriting with an accuracy of over 95%. Supports texts in more than 12 languages.",
    "tech-p2": "DNA analysis compares your genetic data with a worldwide database to identify related families.",
    "tech-dna-title": "DNA Analysis", "tech-dna-desc": "Upload raw data from 23andMe, AncestryDNA or MyHeritage.",
    "forum-tag": "Community", "forum-title": "Recent Discussions", "forum-desc": "Join an active community of genealogy enthusiasts.",
    "fi1-title": "Church Records from Russia — Where to Find Digitised Copies?", "fi1-info": "by Maria K. · 2 hours ago · Category: Archives",
    "fi2-title": "Improving HTR Results: Tips & Tricks", "fi2-info": "by Hans B. · 5 hours ago · Category: OCR/HTR",
    "fi3-title": "DNA Match Found — What to Do Next?", "fi3-info": "by Anna S. · 1 day ago · Category: DNA",
    "fi4-title": "GAMLB AI Assistant: User Experiences", "fi4-info": "by Peter L. · 2 days ago · Category: AI",
    "replies": "Replies",
    "cta-title": "Begin Your Journey into the Past", "cta-desc": "Over 500,000 genealogists already trust GAMLB.", "cta-btn": "Register for Free",
    "footer-legal": "Legal", "footer-privacy": "Privacy Policy", "footer-terms": "Terms of Use", "footer-imprint": "Imprint", "footer-contact": "Contact",
    "footer-rights": "All rights reserved",
    "modal-title": "Welcome to GAMLB", "modal-desc": "Discover your family history",
    "tab-login": "Sign In", "tab-register": "Sign Up",
    "form-email": "Email", "form-password": "Password", "form-name": "Full Name",
    "form-login-btn": "Sign In", "form-register-btn": "Register for Free",
    "oauth-google": "Continue with Google", "oauth-or": "or",
    "reg-subscription-title": "Subscription", "reg-subscription-note": "Choose a plan to continue registration.",
    "reg-choose-plan": "No plan selected — click to choose", "form-register-continue-with": "Continue with",
    "ph-lastname": "Smith", "ph-firstname": "John",
    "form-lastname": "Last name", "form-firstname": "First name", "form-patronymic": "Patronymic", "form-address": "Home address", "form-optional": "optional",
    "form-forgot-link": "Forgot password?", "back-to-login-link": "Back to sign in",
    "form-code": "Confirmation code", "form-new-password": "New password (min. 8 characters)",
    "verify-desc": "We sent a confirmation code to {email}.", "verify-submit-btn": "Confirm", "verify-resend-link": "Resend code", "verify-resent": "Code resent.",
    "forgot-desc": "Enter your email address — we'll send you a code to reset your password.", "forgot-submit-btn": "Send code",
    "reset-desc": "Enter the code from the email and your new password.", "reset-submit-btn": "Save password", "reset-done": "Password changed. Please sign in with your new password.",
    "err-email-password-required": "Please enter email and password.", "err-invalid-credentials": "Wrong email or password.", "err-account-blocked": "Your account has been blocked.",
    "err-invalid-input": "Invalid input.", "err-network": "Network error. Is the server reachable?", "err-plan-required": "Please choose a plan.",
    "err-lastname-required": "Please enter your last name.", "err-firstname-required": "Please enter your first name.", "err-patronymic-required": "Please enter your patronymic.",
    "err-address-required": "Please enter your address.", "err-email-required": "Please enter your email.", "err-password-length": "Password must be at least 8 characters.",
    "err-email-exists": "This email is already registered.", "err-code-format": "The code is 6 digits.", "err-code-invalid": "Invalid or expired code.",
    "plan1-details": "100 people · Forum · Search", "plan2-details": "500 people · Archive · Export", "plan3-details": "Unlimited · all features",
    "profile-account": "My Account", "profile-tree": "Family Tree", "profile-stats": "Statistics", "profile-logout": "Sign Out",
    "dd-sec-tree": "My Tree & Data", "dd-i-tree": "Tree", "dd-i-tree-desc": "Interactive family diagram",
    "dd-i-persons": "Persons List", "dd-i-persons-desc": "All added relatives",
    "dd-i-photos": "Media Archive", "dd-i-photos-desc": "Photos, documents, audio",
    "dd-i-sources": "Sources", "dd-i-sources-desc": "Archival records and links",
    "dd-sec-research": "Research & Search", "dd-i-requests": "My Searches", "dd-i-requests-desc": "Search history",
    "dd-i-matches": "Matches", "dd-i-matches-desc": "Relatives in other trees",
    "dd-i-dna": "DNA Tests", "dd-i-dna-desc": "Genetic matches",
    "dd-sec-collab": "Collaboration", "dd-i-messages": "Messages", "dd-i-messages-desc": "Chat with researchers", "nav-msg-empty": "No messages", "nav-msg-system": "System",
    "dd-i-access": "Tree access", "dd-i-access-desc": "Invite relatives",
    "dd-i-activity": "Activity Feed", "dd-i-activity-desc": "Change history",
    "dd-sec-settings": "Settings & Profile", "dd-i-profile": "Personal Data", "dd-i-profile-desc": "Name, contacts, subscription",
    "dd-i-privacy": "Privacy", "dd-i-privacy-desc": "Visibility to relatives",
    "dd-i-admin": "Administration", "dd-i-admin-desc": "Users, trees, moderation",
    "dd-i-notifications": "Notifications", "dd-i-notifications-desc": "Birthdays and matches",
    "dd-i-import": "Export/Import", "dd-i-import-desc": "GEDCOM format",
    "ht-cheatsheet": "Keyboard shortcuts", "ht-cheatsheet-title": "Keyboard shortcuts",
    "ht-cheatsheet-global": "Global", "ht-cheatsheet-nav": "Navigation", "ht-cheatsheet-edit": "Editing", "ht-cheatsheet-add": "Adding",
    "ht-hk-esc": "Close menu / clear selection", "ht-hk-zoom": "Zoom in / out", "ht-hk-zoom-reset": "Reset zoom & position",
    "ht-hk-arrows": "Move to a neighboring card", "ht-hk-enter": "Open editor", "ht-hk-space": "Center view", "ht-hk-home": "Jump to first generation",
    "ht-hk-e": "Edit", "ht-hk-delete": "Delete", "ht-hk-psbc": "Add parent/spouse/child/sibling (when a person is selected)", "ht-hk-ctrld": "Duplicate",
    "ht-hint-zoom-in": "Zoomed in", "ht-hint-zoom-out": "Zoomed out", "ht-hint-zoom-reset": "Reset", "ht-hint-center": "Centered", "ht-hint-home": "First generation",
    "ht-hint-deleted": "Deleted", "ht-hint-duplicated": "Duplicated — choose a relation", "ht-hint-linked": "Relation created",
    "ht-hint-photo": "Photo added", "ht-hint-unlinked": "Relation removed", "ht-hint-saved": "Saved",
    "ht-addrel-title": "Add relative for", "ht-addrel-father": "Father", "ht-addrel-mother": "Mother", "ht-addrel-spouse": "Spouse", "ht-addrel-son": "Son", "ht-addrel-daughter": "Daughter", "ht-addrel-brother": "Brother", "ht-addrel-sister": "Sister", "ht-addrel-partner2": "Add another partner", "ht-addrel-partner2-sub": "Wife, ex-wife, partner, …", "ht-ghost-close": "Close", "ht-sex-unknown": "Unknown", "acc-delete": "Delete account", "form-optional": "(optional)",
    "ht-relpick-title": "Set relation", "ht-relpick-parent": "is a parent of", "ht-relpick-spouse": "is a spouse of", "ht-relpick-child": "is a child of", "ht-relpick-sibling": "is a sibling of",
    "ht-ctx-edit": "Edit", "ht-ctx-add-father": "Add father", "ht-ctx-add-mother": "Add mother", "ht-ctx-add-spouse": "Add spouse", "ht-ctx-add-son": "Add son", "ht-ctx-add-daughter": "Add daughter", "ht-ctx-add-brother": "Add brother", "ht-ctx-add-sister": "Add sister",
    "ht-ctx-delete": "Delete", "ht-ctx-photo": "Add photo", "ht-ctx-invite": "Invite", "ht-ctx-records": "Archive records", "ht-ctx-matches": "Matches", "ht-soon": "soon",
    "ht-edit-title": "Edit person", "ht-f-firstname": "First name", "ht-f-patronymic": "Patronymic", "ht-f-lastname": "Surname", "ht-f-sex": "Sex", "ht-sex-male": "Male", "ht-sex-female": "Female", "ht-f-birthdate": "Birth date", "ht-f-birthplace": "Birth place", "ht-f-deathdate": "Death date", "ht-f-deathplace": "Death place", "ht-living-status": "Status", "ht-living-alive": "Living", "ht-living-deceased": "Deceased", "ht-date-exact": "Exact", "ht-date-approx": "Approximate", "ht-marriage-date": "Marriage date", "ht-marriage-place": "Marriage place", "ht-marriage-status-none": "Not set", "ht-marriage-status-married": "Married", "ht-marriage-status-divorced": "Divorced", "ht-marriage-status-widowed": "Widowed",
    "ht-v-name": "Please enter a name.", "ht-b-cancel": "Cancel", "ht-b-save": "Save", "ht-b-create": "Create profile", "ht-b-saving": "Saving…",
    "ht-b-edit": "Edit", "ht-b-photo": "Add photo", "ht-b-crop-photo": "Crop", "ht-crop-title": "Crop photo", "ht-crop-hint": "Drag to move, use the buttons to zoom.", "ht-b-delete": "Delete",
    "ht-rel-parents": "Parents", "ht-rel-children": "Children", "ht-rel-spouses": "Spouses", "ht-rel-siblings": "Siblings", "ht-rel-none": "No relations yet",
    "ht-c-person": "Delete this person?", "ht-c-relationship": "Remove this relation?", "ht-x-error": "Error: "
  }
};

// Язык хранится в localStorage под общим ключом — его читают и гостевая страница,
// и React-кабинет (/app), поэтому выбор пользователя сохраняется на всех страницах.
const LANG_STORAGE_KEY = 'gamlb_lang';
const SUPPORTED_LANGS = ['de', 'en', 'ru'];

function readStoredLang() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
  } catch (e) { /* localStorage может быть недоступен — тогда просто язык по умолчанию */ }
  return 'de';
}

let currentLang = readStoredLang();
let pendingVerifyEmail = null;
let pendingResetEmail = null;

// Глобальный доступ к переводам (внутри отдельных функций объявлены свои локальные t).
function t(key) {
  return (translations[currentLang] && translations[currentLang][key])
      || (translations.de && translations.de[key])
      || key;
}

function setLang(lang) {
  currentLang = lang;
  window.dispatchEvent(new CustomEvent('gamlb:langchange', { detail: lang }));
  try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch (e) { /* не критично */ }
  document.querySelectorAll('.lang-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.lang-btn').forEach(b => { if(b.textContent === lang.toUpperCase()) b.classList.add('active'); });
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if(translations[lang][key]) el.textContent = translations[lang][key];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    if(translations[lang][key]) el.setAttribute('placeholder', translations[lang][key]);
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const key = el.getAttribute('data-i18n-title');
    if(!translations[lang][key]) return;
    let title = translations[lang][key];
    if (el.hasAttribute('data-i18n-title-soon') && translations[lang]['ht-soon']) title += ' (' + translations[lang]['ht-soon'] + ')';
    el.setAttribute('title', title);
  });
  updateVerifyDesc();
  document.documentElement.lang = lang;
  // Дерево на главной отрисовано скриптом, а не через data-i18n — перерисовываем его,
  // чтобы подписи («Без имени», сообщения о пустом дереве) сменили язык.
  const homeTreeSection = document.getElementById('homeTree');
  if (homeTreeSection && !homeTreeSection.hidden) loadHomeTree();
}

// Synchronise all translated content with the declared default language on first load.
setLang(currentLang);

function openModal(tab) {
  // Человек уже вошёл — форма входа/регистрации ему не нужна, ведём в кабинет.
  if (window.gamlbSessionGuard && window.gamlbSessionGuard.isActive()) {
    window.location.href = '/app';
    return;
  }
  document.getElementById('modal').classList.add('active');
  switchTab(tab);
  setTimeout(() => renderGoogleButton('googleBtnContainer'), 80);
}

function closeModal() {
  const modal = document.getElementById('modal');
  if (modal.classList.contains('gate-mode')) return; // нельзя закрыть шлюз без входа
  modal.classList.remove('active');
}

const ALL_PANELS = ['login', 'register', 'verify', 'forgot', 'reset'];

function switchTab(tab) {
  document.querySelectorAll('.modal-tab').forEach((t, i) => {
    t.classList.toggle('active', (i === 0 && tab === 'login') || (i === 1 && tab === 'register'));
  });
  document.getElementById('panel-login').classList.toggle('active', tab === 'login');
  document.getElementById('panel-register').classList.toggle('active', tab === 'register');
  // Тариф на регистрации не спрашивается вовсе: аккаунт создаётся с единым
  // базовым уровнем доступа, подписка предлагается позже в кабинете.
}

// Показывает один из служебных экранов (подтверждение email, забыли пароль)
// поверх обычных вкладок Login/Register — используется после регистрации,
// при попытке входа с неподтверждённым email, и в флоу сброса пароля.
function showPanel(panel) {
  const tabsEl = document.querySelector('.modal-tabs');
  const isTabPanel = panel === 'login' || panel === 'register';
  if (tabsEl) tabsEl.style.display = isTabPanel ? '' : 'none';
  ALL_PANELS.forEach(p => {
    document.getElementById('panel-' + p).classList.toggle('active', p === panel);
  });
  if (isTabPanel) switchTab(panel);
}

// ── УТИЛИТЫ ──────────────────────────────────────────────────────────────────

function setLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  btn.style.opacity = loading ? '0.7' : '1';
  btn.style.cursor  = loading ? 'wait' : '';
}

function showError(panelId, msg) {
  const el = document.getElementById(panelId + '-error');
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

// ── ВХОД ─────────────────────────────────────────────────────────────────────


async function submitLogin() {
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  showError('login', '');

  if (!email || !password) { showError('login', translations[currentLang]['err-email-password-required'] || 'Bitte E-Mail und Passwort eingeben.'); return; }

  setLoading('loginBtn', true);
  try {
    const res  = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (body.error === 'EMAIL_NOT_VERIFIED') {
        openVerifyPanel(body.email || email);
        return;
      }
      const msgs = {
        INVALID_CREDENTIALS: translations[currentLang]['err-invalid-credentials'] || 'Falsche E-Mail oder Passwort.',
        ACCOUNT_BLOCKED:     translations[currentLang]['err-account-blocked'] || 'Ihr Konto wurde gesperrt.',
        INVALID_INPUT:       translations[currentLang]['err-invalid-input'] || 'Ungültige Eingabe.'
      };
      showError('login', msgs[body.error] || ('Fehler: ' + (body.error || res.status)));
      return;
    }
    await goAfterLogin();
  } catch(e) {
    showError('login', translations[currentLang]['err-network'] || 'Netzwerkfehler. Ist der Server erreichbar?');
  } finally {
    setLoading('loginBtn', false);
  }
}

// Enter в полях логина/регистрации
document.addEventListener('DOMContentLoaded', () => {
  ['login-email','login-password'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') submitLogin(); });
  });
  ['reg-lastname','reg-firstname','reg-email','reg-password'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') submitRegister(); });
  });
  const verifyCode = document.getElementById('verify-code');
  if (verifyCode) verifyCode.addEventListener('keydown', e => { if (e.key === 'Enter') submitVerifyEmail(); });
  const forgotEmail = document.getElementById('forgot-email');
  if (forgotEmail) forgotEmail.addEventListener('keydown', e => { if (e.key === 'Enter') submitForgotPassword(); });
  const resetPw = document.getElementById('reset-password');
  if (resetPw) resetPw.addEventListener('keydown', e => { if (e.key === 'Enter') submitResetPassword(); });
});

// ── РЕГИСТРАЦИЯ ───────────────────────────────────────────────────────────────

async function submitRegister() {
  const lastName    = document.getElementById('reg-lastname').value.trim();
  const firstName   = document.getElementById('reg-firstname').value.trim();
  const email       = document.getElementById('reg-email').value.trim();
  const password    = document.getElementById('reg-password').value;
  showError('register', '');

  const t = key => translations[currentLang][key];

  // Обязательны фамилия, имя, почта и пароль — как у MyHeritage и прочих.
  // Отчество в регистрации аккаунта не спрашивается вовсе: у персон в древе
  // оно остаётся (это другая сущность), а владельцу учётной записи не нужно.
  // Адрес из регистрации убран: спрашивать его до того, как человек что-то
  // увидел на сайте, — лишний барьер, а для подписки он спрашивается позже.
  // Тариф тоже не спрашивается: сервер выдаёт единый базовый уровень доступа.
  //
  // Ошибки собираются все сразу: прежде каждая проверка обрывала остальные,
  // и человек узнавал о них по одной, за три-четыре подхода.
  const problems = [];
  if (!lastName)           problems.push(t('err-lastname-required') || 'Bitte Nachname eingeben.');
  if (!firstName)          problems.push(t('err-firstname-required') || 'Bitte Vorname eingeben.');
  if (!email)              problems.push(t('err-email-required') || 'Bitte E-Mail eingeben.');
  if (password.length < 8) problems.push(t('err-password-length') || 'Passwort muss mindestens 8 Zeichen haben.');
  if (problems.length) { showError('register', problems.join(' ')); return; }

  setLoading('registerContinueBtn', true);
  try {
    const res  = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lastName, firstName, email, password })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msgs = {
        EMAIL_ALREADY_EXISTS: t('err-email-exists') || 'Diese E-Mail ist bereits registriert.',
        INVALID_INPUT:        t('err-invalid-input') || 'Ungültige Eingabe. Bitte alle Felder prüfen.'
      };
      showError('register', msgs[body.error] || ('Fehler: ' + (body.error || res.status)));
      return;
    }
    // Сессия не выдаётся сразу — сначала нужно подтвердить email кодом из письма.
    openVerifyPanel(body.email || email);
  } catch(e) {
    showError('register', t('err-network') || 'Netzwerkfehler. Ist der Server erreichbar?');
  } finally {
    setLoading('registerContinueBtn', false);
  }
}

// ── ПОДТВЕРЖДЕНИЕ EMAIL ──────────────────────────────────────────────────────

function openVerifyPanel(email) {
  pendingVerifyEmail = email;
  updateVerifyDesc();
  document.getElementById('verify-code').value = '';
  showPanel('verify');
}

function updateVerifyDesc() {
  const p = document.querySelector('[data-i18n-template="verify-desc"]');
  if (!p || !pendingVerifyEmail) return;
  const template = translations[currentLang]['verify-desc'] || 'Wir haben einen Bestätigungscode an {email} gesendet.';
  const [before, after] = template.split('{email}');
  p.textContent = '';
  p.appendChild(document.createTextNode(before));
  const strong = document.createElement('strong');
  strong.id = 'verify-email-shown';
  strong.textContent = pendingVerifyEmail;
  p.appendChild(strong);
  if (after) p.appendChild(document.createTextNode(after));
}

function showVerifyMessage(kind, msg) {
  const errEl = document.getElementById('verify-error');
  const okEl  = document.getElementById('verify-success');
  errEl.style.display = kind === 'error' ? 'block' : 'none';
  okEl.style.display   = kind === 'success' ? 'block' : 'none';
  if (kind === 'error') errEl.textContent = msg;
  if (kind === 'success') okEl.textContent = msg;
}

async function submitVerifyEmail() {
  const code = document.getElementById('verify-code').value.trim();
  const t = key => translations[currentLang][key];
  showVerifyMessage('', '');
  if (!pendingVerifyEmail) return;
  if (!/^\d{6}$/.test(code)) { showVerifyMessage('error', t('err-code-format') || 'Der Code besteht aus 6 Ziffern.'); return; }

  setLoading('verifyBtn', true);
  try {
    const res = await fetch('/api/auth/verify-email', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: pendingVerifyEmail, code })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msgs = { INVALID_OR_EXPIRED_CODE: t('err-code-invalid') || 'Ungültiger oder abgelaufener Code.' };
      showVerifyMessage('error', msgs[body.error] || ('Fehler: ' + (body.error || res.status)));
      return;
    }
    pendingVerifyEmail = null;
    await goAfterLogin();
  } catch(e) {
    showVerifyMessage('error', t('err-network') || 'Netzwerkfehler. Ist der Server erreichbar?');
  } finally {
    setLoading('verifyBtn', false);
  }
}

async function resendVerification() {
  const t = key => translations[currentLang][key];
  if (!pendingVerifyEmail) return;
  try {
    await fetch('/api/auth/resend-verification', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: pendingVerifyEmail })
    });
    showVerifyMessage('success', t('verify-resent') || 'Code erneut gesendet.');
  } catch(e) {
    showVerifyMessage('error', t('err-network') || 'Netzwerkfehler. Ist der Server erreichbar?');
  }
}

// ── ЗАБЫЛИ ПАРОЛЬ ─────────────────────────────────────────────────────────────


async function submitForgotPassword() {
  const email = document.getElementById('forgot-email').value.trim();
  const t = key => translations[currentLang][key];
  showError('forgot', '');
  if (!email) { showError('forgot', t('err-email-required') || 'Bitte E-Mail eingeben.'); return; }

  setLoading('forgotBtn', true);
  try {
    await fetch('/api/auth/forgot-password', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    // Ответ сервера намеренно одинаков независимо от того, существует ли аккаунт.
    pendingResetEmail = email;
    document.getElementById('reset-code').value = '';
    document.getElementById('reset-password').value = '';
    showPanel('reset');
  } catch(e) {
    showError('forgot', t('err-network') || 'Netzwerkfehler. Ist der Server erreichbar?');
  } finally {
    setLoading('forgotBtn', false);
  }
}

async function submitResetPassword() {
  const code        = document.getElementById('reset-code').value.trim();
  const newPassword = document.getElementById('reset-password').value;
  const t = key => translations[currentLang][key];
  showError('reset', '');
  if (!pendingResetEmail) { showPanel('forgot'); return; }
  if (!/^\d{6}$/.test(code)) { showError('reset', t('err-code-format') || 'Der Code besteht aus 6 Ziffern.'); return; }
  if (newPassword.length < 8) { showError('reset', t('err-password-length') || 'Passwort muss mindestens 8 Zeichen haben.'); return; }

  setLoading('resetBtn', true);
  try {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: pendingResetEmail, code, newPassword })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msgs = { INVALID_OR_EXPIRED_CODE: t('err-code-invalid') || 'Ungültiger oder abgelaufener Code.' };
      showError('reset', msgs[body.error] || ('Fehler: ' + (body.error || res.status)));
      return;
    }
    pendingResetEmail = null;
    showPanel('login');
    showError('login', '');
    document.getElementById('login-email').value = '';
    document.getElementById('login-password').value = '';
    showError('login', t('reset-done') || 'Passwort geändert. Bitte melden Sie sich mit dem neuen Passwort an.');
  } catch(e) {
    showError('reset', t('err-network') || 'Netzwerkfehler. Ist der Server erreichbar?');
  } finally {
    setLoading('resetBtn', false);
  }
}

// ── GOOGLE OAUTH (GSI renderButton — без redirect URI) ────────────────────────

const GOOGLE_CLIENT_ID = '131467229339-g0bjrpj7mh05tbb6u71615lj2dmmc3pv.apps.googleusercontent.com';
let googleInitialized = false;

function renderGoogleButton(containerId) {
  if (!GOOGLE_CLIENT_ID || typeof google === 'undefined') return;
  if (!googleInitialized) {
    google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: handleGoogleCredential,
      ux_mode: 'popup',
      auto_select: false
    });
    googleInitialized = true;
  }
  const container = document.getElementById(containerId);
  if (container) {
    container.innerHTML = '';
    google.accounts.id.renderButton(container, {
      type: 'standard', theme: 'outline', size: 'large',
      text: 'continue_with', shape: 'rectangular',
      width: Math.min(container.offsetWidth || 320, 400)
    });
  }
}

async function handleGoogleCredential(response) {
  showError('register', '');
  try {
    const res  = await fetch('/api/auth/google', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: response.credential })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'GOOGLE_LOGIN_FAILED');
    await goAfterLogin();
  } catch(err) {
    showError('register', 'Google-Anmeldung fehlgeschlagen: ' + err.message);
  }
}

// ── СЕССИЯ ────────────────────────────────────────────────────────────────────

// ── Семейное дерево на главной странице ────────────────────────────────
// Показываем дерево вошедшего пользователя. Редактирование — в /app,
// здесь просмотр: масштаб с адаптивной детализацией и фокус на человеке.

const homeTree = {
  treeId: null,
  // Главное лицо древа: от него идёт расширение вниз к потомкам и вверх к предкам.
  rootPersonId: null,
  people: [],
  relationships: [],
  ghostFor: null,
  lineFor: null,
  lineMode: 'line',
  zoom: 100,
  focusId: null,
  pan: { x: 0, y: 0 },
  readOnly: false,
  // Идентификаторы людей, к которым привязан ДНК-тест, — для значка на карточке.
  dnaPersonIds: [],
  // Люди, у которых свёрнута ветвь предков: их родители и всё выше скрыты.
  collapsed: [],
};
const HOME_SETTINGS_KEY = 'gamlb_tree_settings';
const HOME_SETTINGS_DEFAULTS = {
  showGhosts: true, showEditIcon: true, showYears: true, showPlace: true,
  dimDeceased: true, showProgress: true, cardTemplate: 'standard',
  genLimit: 5, showCousins: true,
};
function homeLoadSettings() {
  try {
    const raw = localStorage.getItem(HOME_SETTINGS_KEY);
    return raw ? { ...HOME_SETTINGS_DEFAULTS, ...JSON.parse(raw) } : { ...HOME_SETTINGS_DEFAULTS };
  } catch (e) { return { ...HOME_SETTINGS_DEFAULTS }; }
}
function homeSaveSettings() {
  try { localStorage.setItem(HOME_SETTINGS_KEY, JSON.stringify(homeSettings)); } catch (e) { /* не критично */ }
}
const homeSettings = homeLoadSettings();
let htKeyboardActive = false;
let htDragSourceId = null;
let htDragOverId = null;
let htPanState = null;
let htToastTimer = null;
let htPhotoTargetId = null;
let htSearchTimer = null;

// Экранируем всё, что приходит из базы: имена вводит пользователь.
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// Серый силуэт-заглушка, когда у человека ещё нет фото (вместо цветных инициалов).
function homeSilhouetteSvg(size) {
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
}

// Дата в карточке: «11 мар 1936» на языке интерфейса. В базе даты хранятся как
// введены (12.05.1939, 1939-05-12, просто 1939, «ок. 1912»), поэтому разбираем
// только два однозначных формата, а всё остальное показываем как есть.
// Дата хранится строкой. Точный вид — DD.MM.YYYY, но в старых записях
// встречается свободный текст, из которого достаётся хотя бы год.
function homeSplitDate(value) {
  const raw = String(value || '').trim();
  const empty = { day: '', month: '', year: '' };
  if (!raw) return empty;
  let m = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return { day: String(Number(m[1])), month: String(Number(m[2])), year: m[3] };
  m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return { day: String(Number(m[3])), month: String(Number(m[2])), year: m[1] };
  m = raw.match(/^(\d{1,2})\.(\d{4})$/);
  if (m) return { day: '', month: String(Number(m[1])), year: m[2] };
  const year = raw.match(/(\d{4})/);
  return year ? { day: '', month: '', year: year[1] } : empty;
}

function homeJoinDate(day, month, year) {
  const y = String(year || '').trim();
  if (!y) return '';
  const d = String(day || '').trim();
  const mo = String(month || '').trim();
  if (d && mo) return String(d).padStart(2, '0') + '.' + String(mo).padStart(2, '0') + '.' + y;
  if (mo) return String(mo).padStart(2, '0') + '.' + y;
  return y;
}

function homeMonthNames() {
  const locale = currentLang === 'de' ? 'de-DE' : currentLang === 'en' ? 'en-GB' : 'ru-RU';
  const out = [];
  for (let i = 0; i < 12; i++) {
    try {
      out.push(new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
        .format(new Date(Date.UTC(2000, i, 1))));
    } catch (e) { out.push(String(i + 1)); }
  }
  return out;
}

function homeDayOptions(selected) {
  let html = '<select data-bd-day style="width:64px"><option value=""></option>';
  for (let d = 1; d <= 31; d++) {
    html += '<option value="' + d + '"' + (String(selected) === String(d) ? ' selected' : '') + '>' + d + '</option>';
  }
  return html + '</select>';
}

function homeMonthOptions(selected) {
  const names = homeMonthNames();
  let html = '<select data-bd-month style="width:78px"><option value=""></option>';
  for (let i = 0; i < 12; i++) {
    const v = i + 1;
    html += '<option value="' + v + '"' + (String(selected) === String(v) ? ' selected' : '') +
            '>' + escapeHtml(names[i]) + '</option>';
  }
  return html + '</select>';
}

function homeFormatDate(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const m = raw.match(/^(\d{2})\.(\d{2})\.(\d{4})$/) || raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return raw;
  const iso = m[1].length === 4;
  const year = Number(iso ? m[1] : m[3]);
  const month = Number(iso ? m[2] : m[2]);
  const day = Number(iso ? m[3] : m[1]);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Несуществующая дата (31.02) молча переехала бы на 3 марта — такое показываем как есть.
  if (isNaN(date.getTime()) || date.getUTCDate() !== day || date.getUTCMonth() !== month - 1) return raw;
  const locale = currentLang === 'de' ? 'de-DE' : currentLang === 'en' ? 'en-GB' : 'ru-RU';
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(date).replace(/\s*г\.$/, '');
  } catch (e) { return raw; }
}

// Только год из любой записи даты: «12.05.1939», «1939-05-12» и «ок. 1939» дают 1939.
function homeYearOf(value) {
  const m = String(value || '').match(/(\d{4})/);
  return m ? m[1] : '';
}

// Карточка содержит оба варианта сразу: короткую строку годов и полные даты
// со значками. Какой из них виден, решают стили по классу масштаба — при зуме
// разметка не пересобирается, переключение мгновенное.
function homeLifeRows(p) {
  // Короткий вариант — только годы. Какой из двух виден, решают стили по
  // классу масштаба: при уменьшении полные даты не читаются и мешают.
  const yb = homeYearOf(p.birth_date);
  const yd = homeYearOf(p.death_date);
  const yearsText = yb || yd ? [yb, yd].filter(Boolean).join(' – ') : '';
  const yearsRow = yearsText
    ? '<span class="ht-years">' + escapeHtml(yearsText) + '</span>'
    : '';
  return yearsRow + homeLifeRowsFull(p);
}

function homeLifeRowsFull(p) {
  // Точные даты рождения и смерти, по строке на событие, без значков перед датой.
  const rows = [];
  const birth = homeFormatDate(p.birth_date);
  const death = homeFormatDate(p.death_date);
  if (birth) rows.push('<span class="ht-life ht-life-full">' + escapeHtml(birth) + '</span>');
  if (death) rows.push('<span class="ht-life ht-life-full">' + escapeHtml(death) + '</span>');
  return rows.join('');
}

// Имя в карточке: каждое слово отдельной строкой. Имя, отчество и фамилия
// склеиваются и разбиваются по пробелам, поэтому составное имя «Johann Peter»
// тоже встаёт в две строки, а не в одну.
function homeNameLines(p, fallback) {
  // Скрытый от этого пользователя живой: «<метка> Фамилия (девичья)», как у
  // Ancestry (решение владельца 02.10) — имени и отчества сервер не отдал.
  if (p.privacyMasked) {
    const hidden = [t('ht-private'), p.surname, p.maiden_name ? '(' + p.maiden_name + ')' : '']
      .map(v => String(v || '').trim())
      .filter(Boolean);
    return hidden.map(w => '<span class="ht-name">' + escapeHtml(w) + '</span>').join('');
  }
  // Три строки: имя, отчество, фамилия — каждая на своей строке.
  const lines = [p.given_name, p.patronymic, p.surname]
    .map(v => String(v || '').trim())
    .filter(Boolean);
  const list = lines.length ? lines : [fallback];
  return list.map(w => '<span class="ht-name">' + escapeHtml(w) + '</span>').join('');
}

function homePersonName(p) {
  if (p.privacyMasked) {
    const base = [t('ht-private'), p.surname].filter(Boolean).join(' ').trim();
    return p.maiden_name ? base + ' (' + p.maiden_name + ')' : base;
  }
  return [p.given_name, p.surname].filter(Boolean).join(' ').trim();
}

// Первый внесённый в дерево человек (самый ранний created_at) — точка отсчёта
// для ограничения по числу поколений в настройках отображения.
function homeFirstAddedPerson() {
  if (!homeTree.people.length) return null;
  // Главное лицо древа, назначенное владельцем. Пока не назначено —
  // первый внесённый человек, как было раньше.
  if (homeTree.rootPersonId) {
    const root = homeTree.people.find(p => p.id === homeTree.rootPersonId);
    if (root) return root;
  }
  return [...homeTree.people].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0];
}

// Раскладываем людей по поколениям: у кого нет родителей в дереве — верхний уровень.
// Супруги приравниваются по уровню друг к другу, иначе жена без родителей в дереве
// оказывалась в самом верхнем ряду, а не рядом с мужем.
function computeHomeGenerations(people, relationships) {
  const ids = new Set(people.map(p => p.id));
  const parentsOf = new Map();
  people.forEach(p => parentsOf.set(p.id, []));
  const spouseLinks = [];
  const siblingLinks = [];
  const childrenOf = new Map();
  relationships.forEach(r => {
    if (r.relation_type === 'parent' && parentsOf.has(r.to_person_id)) {
      parentsOf.get(r.to_person_id).push(r.from_person_id);
      if (ids.has(r.from_person_id)) {
        if (!childrenOf.has(r.from_person_id)) childrenOf.set(r.from_person_id, []);
        childrenOf.get(r.from_person_id).push(r.to_person_id);
      }
    } else if (r.relation_type === 'spouse' && ids.has(r.from_person_id) && ids.has(r.to_person_id)) {
      spouseLinks.push([r.from_person_id, r.to_person_id]);
    } else if (r.relation_type === 'sibling' && ids.has(r.from_person_id) && ids.has(r.to_person_id)) {
      siblingLinks.push([r.from_person_id, r.to_person_id]);
    }
  });

  const gen = new Map();
  people.forEach(p => gen.set(p.id, 0));
  // Уровни только повышаются, поэтому проход конечен; ограничение по числу
  // проходов дополнительно защищает от циклов в данных.
  for (let pass = 0; pass < people.length + 2; pass++) {
    let changed = false;
    // Ребёнок всегда ниже любого своего родителя.
    people.forEach(p => {
      (parentsOf.get(p.id) || []).forEach(par => {
        if (!gen.has(par)) return;
        const want = gen.get(par) + 1;
        if (want > gen.get(p.id)) { gen.set(p.id, want); changed = true; }
      });
    });
    // Родитель поднимается к своим детям: его уровень — на один выше самого
    // высокого ребёнка. Без этого отец жены, у которого в древе нет родителей,
    // оставался в верхнем ряду, хотя его дочь стояла двумя рядами ниже.
    childrenOf.forEach((children, parentId) => {
      if (!gen.has(parentId) || !children.length) return;
      const minChild = Math.min(...children.map(c => gen.get(c)).filter(v => v !== undefined));
      if (!Number.isFinite(minChild)) return;
      const want = minChild - 1;
      if (want > gen.get(parentId)) { gen.set(parentId, want); changed = true; }
    });
    // Братья и сёстры — в одном ряду.
    siblingLinks.forEach(([a, b]) => {
      const want = Math.max(gen.get(a), gen.get(b));
      if (gen.get(a) < want) { gen.set(a, want); changed = true; }
      if (gen.get(b) < want) { gen.set(b, want); changed = true; }
    });
    // Супруги — в одном ряду; берём более глубокий уровень из двух.
    spouseLinks.forEach(([a, b]) => {
      const want = Math.max(gen.get(a), gen.get(b));
      if (gen.get(a) < want) { gen.set(a, want); changed = true; }
      if (gen.get(b) < want) { gen.set(b, want); changed = true; }
    });
    if (!changed) break;
  }
  return gen;
}

// Родня выбранного человека: предки, потомки, супруги. Остальные приглушаются.
// Разделение древа на кровную родню главного лица и тех, кто вошёл через
// брак. Обход идёт только по связям родитель-ребёнок: переход через супруга
// не делает его родню кровной.
function homeBloodAndMarriedIn(anchorId, relationships) {
  const up = new Map(), down = new Map(), spouses = new Map();
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  relationships.forEach(r => {
    if (r.relation_type === 'parent') {
      push(up, r.to_person_id, r.from_person_id);
      push(down, r.from_person_id, r.to_person_id);
    } else if (r.relation_type === 'spouse') {
      push(spouses, r.from_person_id, r.to_person_id);
      push(spouses, r.to_person_id, r.from_person_id);
    }
  });

  // Кровные — это предки главного лица и все их потомки (сюда попадают
  // братья, дяди, кузены), плюс его собственные потомки. Простой обход
  // «вверх и вниз без разбора» ошибочен: спустившись к сыну и поднявшись
  // к его матери, он записал бы в кровные и невестку.
  const blood = new Set();
  if (anchorId) {
    const ancestors = new Set([anchorId]);
    const upQueue = [anchorId];
    while (upQueue.length) {
      const cur = upQueue.shift();
      (up.get(cur) || []).forEach(pid => {
        if (ancestors.has(pid)) return;
        ancestors.add(pid);
        upQueue.push(pid);
      });
    }
    const downQueue = [...ancestors];
    ancestors.forEach(id => blood.add(id));
    while (downQueue.length) {
      const cur = downQueue.shift();
      (down.get(cur) || []).forEach(cid => {
        if (blood.has(cid)) return;
        blood.add(cid);
        downQueue.push(cid);
      });
    }
  }

  const marriedIn = new Set();
  blood.forEach(id => {
    (spouses.get(id) || []).forEach(sp => { if (!blood.has(sp)) marriedIn.add(sp); });
  });

  return { blood: blood, marriedIn: marriedIn, up: up, down: down, spouses: spouses };
}

// Все потомки человека, вниз до упора.
function homeDescendantsOf(id, down) {
  const out = new Set();
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift();
    (down.get(cur) || []).forEach(cid => {
      if (out.has(cid)) return;
      out.add(cid);
      queue.push(cid);
    });
  }
  return out;
}

// Все предки человека, вверх до упора.
function homeAncestorsOf(id, up) {
  const out = new Set();
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift();
    (up.get(cur) || []).forEach(pid => {
      if (out.has(pid)) return;
      out.add(pid);
      queue.push(pid);
    });
  }
  return out;
}

function homeRelatedTo(id, relationships) {
  const parents = new Map(), children = new Map(), spouses = new Map(), siblings = new Map();
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  relationships.forEach(r => {
    if (r.relation_type === 'parent') {
      push(children, r.from_person_id, r.to_person_id);
      push(parents, r.to_person_id, r.from_person_id);
    } else if (r.relation_type === 'spouse') {
      push(spouses, r.from_person_id, r.to_person_id);
      push(spouses, r.to_person_id, r.from_person_id);
    } else if (r.relation_type === 'sibling') {
      push(siblings, r.from_person_id, r.to_person_id);
      push(siblings, r.to_person_id, r.from_person_id);
    }
  });

  const set = new Set([id]);
  const walk = (startId, map) => {
    const queue = [startId];
    while (queue.length) {
      const cur = queue.shift();
      (map.get(cur) || []).forEach(next => {
        if (!set.has(next)) { set.add(next); queue.push(next); }
      });
    }
  };
  // Братья и сёстры — такая же прямая родня, как родители и дети. Человек,
  // привязанный к древу единственной связью sibling, без этого выпадал из
  // линии целиком: у него нет ни одной связи parent, по которой его можно
  // было бы найти.
  const kin = new Set([id]);
  const kinQueue = [id];
  while (kinQueue.length) {
    const cur = kinQueue.shift();
    (siblings.get(cur) || []).forEach(next => {
      if (!kin.has(next)) { kin.add(next); kinQueue.push(next); }
    });
  }
  kin.forEach(k => set.add(k));
  // Предки поднимаются от каждого из братьев, а не только от исходного
  // человека: родители брата — это и его родители тоже.
  kin.forEach(k => walk(k, parents));
  // Родные братья и сёстры по общим родителям. Явная связь sibling есть
  // не всегда — чаще родство выражено общим отцом, и без этого прохода
  // при выключенной галочке двоюродной родни из древа пропадали родные
  // братья, хотя двоюродными они не являются.
  (parents.get(id) || []).forEach(pid => {
    (children.get(pid) || []).forEach(child => set.add(child));
  });
  walk(id, children);
  // Супруг и его родители — родня первой степени. Раньше тесть и тёща
  // попадали в древо только при включённой галочке двоюродной родни,
  // хотя двоюродными они не являются.
  (spouses.get(id) || []).forEach(sp => {
    set.add(sp);
    (parents.get(sp) || []).forEach(pp => set.add(pp));
  });
  return set;
}

// Насколько полно заполнен профиль — мотивирует дополнять дерево.
function homeCompleteness(p) {
  const checks = [
    !!p.given_name,
    !!p.surname,
    !!p.birth_date,
    !!p.birth_place,
    p.living_status === 'living' || !!p.death_date,
  ];
  return Math.round(checks.filter(Boolean).length / checks.length * 100);
}

function homeZoomClass(zoom) {
  // Ниже 100% карточка показывает только годы — класс добавляется отдельно,
  // чтобы не смешивать его с размерами шрифта.
  const years = zoom < 100 ? ' zoom-years' : '';
  if (zoom < 75) return 'zoom-far' + years;
  if (zoom < 115) return 'zoom-mid' + years;
  return 'zoom-near' + years;
}

// Супруги (relation_type spouse) — карта id → Set(id супругов), нужна для группировки в кластеры.
function homeSpouseMap() {
  const map = new Map();
  homeTree.relationships.filter(r => r.relation_type === 'spouse').forEach(r => {
    if (!map.has(r.from_person_id)) map.set(r.from_person_id, new Set());
    if (!map.has(r.to_person_id)) map.set(r.to_person_id, new Set());
    map.get(r.from_person_id).add(r.to_person_id);
    map.get(r.to_person_id).add(r.from_person_id);
  });
  return map;
}

// Разбивает список поколения на кластеры супругов, чтобы пары были визуально рядом.
// Кластер собирается по связям, а не по соседству в массиве: муж и жена окажутся
// рядом независимо от того, в каком порядке их добавляли и сколько людей в поколении.
function homeBuildClusters(list, spouseMap) {
  const clusters = [];
  const used = new Set();
  const byId = new Map(list.map(p => [p.id, p]));
  list.forEach(p => {
    if (used.has(p.id)) return;
    // Обход в ширину по супружеским связям: подхватывает и повторные браки
    // (муж → вторая жена → её другой супруг), чтобы блок не разрывался.
    const cluster = [];
    const queue = [p.id];
    used.add(p.id);
    while (queue.length) {
      const cur = byId.get(queue.shift());
      if (!cur) continue;
      cluster.push(cur);
      (spouseMap.get(cur.id) || new Set()).forEach(sid => {
        if (used.has(sid) || !byId.has(sid)) return;
        used.add(sid);
        queue.push(sid);
      });
    }
    clusters.push(orderCoupleBySex(cluster));
  });
  return clusters;
}

// Внутри супружеского блока муж всегда слева, жена справа.
// Пара из двух человек переставляется; в блоках с повторными браками
// порядок не трогаем — там перестановка разорвала бы цепочку супругов.
function orderCoupleBySex(cluster) {
  if (cluster.length !== 2) return cluster;
  const [a, b] = cluster;
  if (a.sex === 'female' && b.sex === 'male') return [b, a];
  return cluster;
}

// Семьи для рисования связей: одна семья — это набор родителей и все их общие дети.
// Дети от разных браков дают разные семьи, поэтому линии не смешиваются.
function homeBuildFamilies(visiblePeople, relationships) {
  const visible = new Set(visiblePeople.map(p => p.id));
  const parentsOf = new Map();
  const siblingLinks = [];
  relationships.forEach(r => {
    if (r.relation_type === 'sibling') {
      if (visible.has(r.from_person_id) && visible.has(r.to_person_id)) {
        siblingLinks.push([r.from_person_id, r.to_person_id]);
      }
      return;
    }
    if (r.relation_type !== 'parent') return;
    if (!visible.has(r.from_person_id) || !visible.has(r.to_person_id)) return;
    if (!parentsOf.has(r.to_person_id)) parentsOf.set(r.to_person_id, new Set());
    parentsOf.get(r.to_person_id).add(r.from_person_id);
  });

  // Брат или сестра без собственных связей parent наследует родителей
  // сиблинга — иначе такой человек стоит в своём ряду без единой линии.
  // Проходов не больше числа связей: цепочка братьев сходится за конечное
  // число шагов, лишний проход только подтверждает отсутствие изменений.
  for (let pass = 0; pass < siblingLinks.length + 1; pass++) {
    let changed = false;
    siblingLinks.forEach(([a, b]) => {
      const pa = parentsOf.get(a);
      const pb = parentsOf.get(b);
      const aHas = pa && pa.size > 0;
      const bHas = pb && pb.size > 0;
      if (aHas && !bHas) { parentsOf.set(b, new Set(pa)); changed = true; }
      else if (bHas && !aHas) { parentsOf.set(a, new Set(pb)); changed = true; }
    });
    if (!changed) break;
  }

  // Второй родитель достраивается по браку: если у ребёнка указан один
  // родитель, а у того есть супруг в древе, ребёнок считается общим и линия
  // идёт от пары, а не от одного человека — так видно, что дети родные обоим.
  //
  // Допущение неверно для детей от предыдущего брака: такой ребёнок будет
  // приписан нынешнему супругу. Чтобы этого избежать, у ребёнка нужно явно
  // указать обоих настоящих родителей — тогда достраивание не срабатывает.
  const spouseOf = new Map();
  relationships.forEach(r => {
    if (r.relation_type !== 'spouse') return;
    if (!visible.has(r.from_person_id) || !visible.has(r.to_person_id)) return;
    if (!spouseOf.has(r.from_person_id)) spouseOf.set(r.from_person_id, new Set());
    if (!spouseOf.has(r.to_person_id)) spouseOf.set(r.to_person_id, new Set());
    spouseOf.get(r.from_person_id).add(r.to_person_id);
    spouseOf.get(r.to_person_id).add(r.from_person_id);
  });
  parentsOf.forEach((parents, childId) => {
    if (parents.size !== 1) return;
    const only = [...parents][0];
    const mates = spouseOf.get(only);
    if (!mates || mates.size !== 1) return;
    const mate = [...mates][0];
    if (mate === childId) return;
    parents.add(mate);
  });

  const families = new Map();
  parentsOf.forEach((parents, childId) => {
    const ids = [...parents].sort();
    const key = ids.join('|');
    if (!families.has(key)) families.set(key, { parents: ids, children: [] });
    families.get(key).children.push(childId);
  });
  return [...families.values()];
}

// Пары супругов, обе карточки которых сейчас на экране — для линии брака со значком.
function homeVisibleSpousePairs(visiblePeople, relationships) {
  const visible = new Set(visiblePeople.map(p => p.id));
  const seen = new Set();
  const pairs = [];
  relationships.forEach(r => {
    if (r.relation_type !== 'spouse') return;
    if (!visible.has(r.from_person_id) || !visible.has(r.to_person_id)) return;
    const key = [r.from_person_id, r.to_person_id].sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push([r.from_person_id, r.to_person_id]);
  });
  return pairs;
}

// Плавное колено: вертикаль вниз, скруглённый поворот, горизонталь, скруглённый
// поворот, вертикаль вниз к карточке. Радиус подстраивается под размер отрезков,
// чтобы на коротких расстояниях дуги не перекрывали друг друга.
function homeElbowPath(x1, y1, x2, y2, busY) {
  // Строгие прямые углы. Координаты сажаются на полупиксель: линия толщиной
  // в один пиксель тогда попадает ровно в пиксельную сетку и не размывается
  // в две серые полосы, как это делали дробные значения offsetLeft.
  const snap = v => Math.round(v) + 0.5;
  const sx = snap(x1), sy = snap(y1), ex = snap(x2), ey = snap(y2), by = snap(busY);
  if (sx === ex) return '<path d="M' + sx + ' ' + sy + 'V' + ey + '" class="htl-line"/>';
  // Плавные скругления на поворотах. Радиус ужимается под длину отрезков,
  // чтобы на близко стоящих карточках дуги не наезжали друг на друга.
  const dir = ex > sx ? 1 : -1;
  const r = Math.min(12, Math.abs(ex - sx) / 2, Math.abs(by - sy), Math.abs(ey - by));
  if (r < 1) return '<path d="M' + sx + ' ' + sy + 'V' + by + 'H' + ex + 'V' + ey + '" class="htl-line"/>';
  const d = 'M' + sx + ' ' + sy +
            'V' + (by - r) +
            'Q' + sx + ' ' + by + ' ' + (sx + dir * r) + ' ' + by +
            'H' + (ex - dir * r) +
            'Q' + ex + ' ' + by + ' ' + ex + ' ' + (by + r) +
            'V' + ey;
  return '<path d="' + d + '" class="htl-line"/>';
}

// Круглый значок брака на линии между супругами: заливка + два кольца внутри.
function homeMarriageBadge(cx, cy) {
  return '<g class="htl-badge">' +
           '<circle cx="' + cx + '" cy="' + cy + '" r="13" class="htl-badge-bg"/>' +
           '<circle cx="' + (cx - 3) + '" cy="' + (cy + 1) + '" r="4" class="htl-badge-ring"/>' +
           '<circle cx="' + (cx + 3) + '" cy="' + (cy + 1) + '" r="4" class="htl-badge-ring"/>' +
           '<path d="M' + (cx - 5) + ' ' + (cy - 5) + 'L' + (cx - 2) + ' ' + (cy - 8) +
             'L' + (cx + 2) + ' ' + (cy - 8) + 'L' + (cx + 5) + ' ' + (cy - 5) + '" class="htl-badge-ring"/>' +
         '</g>';
}

// Рисует слой связей поверх раскладки: линия брака, спуск от пары,
// горизонтальная шина над детьми и отвод к каждому ребёнку.
// Координаты берутся из фактического положения карточек (offsetLeft/offsetTop
// относительно холста), поэтому масштаб и перенос строк учитываются сами собой.
// Просвет между соседними блоками одного ряда, в пикселях.
// Значение выведено из образца: 37px при карточке 157px, то есть 0.236
// ширины карточки; при нашей карточке 196px это 46px.
const HOME_CLUSTER_GAP = 46;

// Чистый расчёт горизонтальных позиций. На вход — ряды блоков сверху вниз:
// каждый блок это { width, parent } , где parent — индекс блока в предыдущем
// ряду или -1, если родителя на экране нет. На выходе — левый край каждого
// блока и общая ширина.
//
// Ширина ветви считается снизу вверх: блок занимает не меньше, чем нужно
// всем его потомкам вместе. Затем ряды раскладываются сверху вниз, и родитель
// встаёт по центру над своими детьми. Из-за этого ветвь с четырьмя детьми
// раздвигает соседей, а ветвь без потомков места не занимает.
function homeComputeTreeLayout(rows, gap) {
  const g = typeof gap === 'number' ? gap : HOME_CLUSTER_GAP;
  const childrenOf = [];
  const roots = [];
  for (let r = 0; r < rows.length; r++) {
    childrenOf.push([]);
    for (let i = 0; i < rows[r].length; i++) childrenOf[r].push([]);
  }
  for (let r = 0; r < rows.length; r++) {
    for (let i = 0; i < rows[r].length; i++) {
      const parent = rows[r][i].parent;
      if (r > 0 && parent >= 0 && parent < rows[r - 1].length) childrenOf[r - 1][parent].push(i);
      else roots.push({ row: r, index: i });
    }
  }

  // Ширина поддерева, снизу вверх.
  const span = [];
  for (let r = 0; r < rows.length; r++) span.push(new Array(rows[r].length).fill(0));
  for (let r = rows.length - 1; r >= 0; r--) {
    for (let i = 0; i < rows[r].length; i++) {
      const kids = r + 1 < rows.length ? childrenOf[r][i] : [];
      let kidsWidth = 0;
      for (let k = 0; k < kids.length; k++) {
        kidsWidth += span[r + 1][kids[k]];
        if (k < kids.length - 1) kidsWidth += g;
      }
      span[r][i] = Math.max(rows[r][i].width, kidsWidth);
    }
  }

  const left = [];
  for (let r = 0; r < rows.length; r++) left.push(new Array(rows[r].length).fill(0));

  // Раскладка поддерева: дети встают подряд слева направо, родитель
  // центрируется над ними.
  function place(row, index, startX) {
    const kids = row + 1 < rows.length ? childrenOf[row][index] : [];
    if (!kids.length) {
      left[row][index] = startX + (span[row][index] - rows[row][index].width) / 2;
      return;
    }
    let x = startX;
    // Поддерево может оказаться уже самого блока — тогда дети центрируются
    // под ним, иначе блок повиснет левее своей ветви.
    let kidsWidth = 0;
    for (let k = 0; k < kids.length; k++) {
      kidsWidth += span[row + 1][kids[k]];
      if (k < kids.length - 1) kidsWidth += g;
    }
    if (kidsWidth < span[row][index]) x = startX + (span[row][index] - kidsWidth) / 2;
    for (let k = 0; k < kids.length; k++) {
      place(row + 1, kids[k], x);
      x += span[row + 1][kids[k]] + g;
    }
    const first = kids[0];
    const last = kids[kids.length - 1];
    const center = (left[row + 1][first] + left[row + 1][last] + rows[row + 1][last].width) / 2;
    left[row][index] = center - rows[row][index].width / 2;
  }

  // Корни — блоки без родителя на экране; раскладываются подряд по рядам.
  let cursor = 0;
  roots.forEach(root => {
    place(root.row, root.index, cursor);
    cursor += span[root.row][root.index] + g;
  });

  let total = 0;
  for (let r = 0; r < rows.length; r++) {
    for (let i = 0; i < rows[r].length; i++) {
      total = Math.max(total, left[r][i] + rows[r][i].width);
    }
  }
  return { left: left, width: total };
}

// Применяет расчёт к разметке: ряды становятся системой координат, блоки —
// абсолютно позиционированными. Ширины и высоты берутся из фактически
// отрисованных карточек, поэтому шаблон карточки и язык интерфейса
// учитываются сами собой.
function homeApplyTreeLayout() {
  const canvas = document.getElementById('htCanvas');
  if (!canvas) return;
  const rowEls = [];
  canvas.querySelectorAll('.ht-gen').forEach(el => rowEls.push(el));
  if (!rowEls.length) return;

  // Сброс прошлой раскладки — иначе замеры придут уже искажёнными.
  rowEls.forEach(row => {
    row.style.position = '';
    row.style.width = '';
    row.style.height = '';
    for (let i = 0; i < row.children.length; i++) {
      const c = row.children[i];
      c.style.position = '';
      c.style.left = '';
      c.style.top = '';
    }
  });

  const rows = rowEls.map(row => {
    const out = [];
    for (let i = 0; i < row.children.length; i++) {
      const el = row.children[i];
      const ids = [];
      el.querySelectorAll('[data-person]').forEach(pe => ids.push(pe.getAttribute('data-person')));
      out.push({ el: el, width: el.offsetWidth, height: el.offsetHeight, ids: ids });
    }
    return out;
  });

  const parentsOf = new Map();
  homeTree.relationships.forEach(r => {
    if (r.relation_type !== 'parent') return;
    if (!parentsOf.has(r.to_person_id)) parentsOf.set(r.to_person_id, []);
    parentsOf.get(r.to_person_id).push(r.from_person_id);
  });

  const clusterOfPerson = rows.map(row => {
    const map = new Map();
    row.forEach((c, i) => c.ids.forEach(id => map.set(id, i)));
    return map;
  });

  const input = rows.map((row, ri) => row.map(c => {
    let parent = -1;
    if (ri > 0) {
      const prev = clusterOfPerson[ri - 1];
      c.ids.forEach(id => {
        (parentsOf.get(id) || []).forEach(pid => {
          if (!prev.has(pid)) return;
          const idx = prev.get(pid);
          if (parent === -1 || idx < parent) parent = idx;
        });
      });
    }
    return { width: c.width, parent: parent };
  }));

  const res = homeComputeTreeLayout(input, HOME_CLUSTER_GAP);

  if (!homeApplyTreeLayout.applied) {
    homeApplyTreeLayout.applied = true;
  } else {
    canvas.classList.add('ht-animated');
  }

  rows.forEach((row, ri) => {
    let h = 0;
    row.forEach(c => {
      c.el.style.height = '';
      if (c.el.offsetHeight > h) h = c.el.offsetHeight;
    });
    const rowEl = rowEls[ri];
    rowEl.style.position = 'relative';
    rowEl.style.width = res.width + 'px';
    rowEl.style.height = h + 'px';
    row.forEach((c, i) => {
      c.el.style.position = 'absolute';
      c.el.style.left = res.left[ri][i] + 'px';
      c.el.style.top = '0';
      // Ряд перестал быть flex-контейнером, поэтому выравнивание по высоте
      // задаётся явно — иначе карточка с двумя датами выше соседних.
      c.el.style.height = h + 'px';
    });
  });
}

function drawHomeTreeLinks() {
  const canvas = document.getElementById('htCanvas');
  if (!canvas) return;
  const svg = canvas.querySelector('.ht-links');
  if (!svg) return;
  const data = homeTree.linkData;
  if (!data) return;

  // Координаты приводятся к холсту: блоки ряда позиционируются абсолютно и
  // сами становятся системой отсчёта для своих карточек, поэтому один
  // offsetLeft карточки дал бы положение внутри блока, а не в древе.
  const boxOf = id => {
    const el = canvas.querySelector('.ht-person[data-person="' + String(id).replace(/"/g, '') + '"]');
    if (!el) return null;
    let left = 0, top = 0, node = el;
    while (node && node !== canvas) {
      left += node.offsetLeft;
      top += node.offsetTop;
      node = node.offsetParent;
    }
    return { left: left, top: top, w: el.offsetWidth, h: el.offsetHeight,
             cx: left + el.offsetWidth / 2, bottom: top + el.offsetHeight,
             cy: top + el.offsetHeight / 2 };
  };

  const parts = [];
  const line = (x1, y1, x2, y2) =>
    '<path d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + '" class="htl-line"/>';

  // Положение значка колец по паре супругов: от него пойдёт спуск к детям.
  const spouseBadge = new Map();

  // Линия брака между супругами + значок колец посередине.
  data.spousePairs.forEach(([aId, bId]) => {
    const a = boxOf(aId), b = boxOf(bId);
    if (!a || !b) return;
    const left = a.left < b.left ? a : b;
    const right = a.left < b.left ? b : a;
    // Соединяем только соседние по горизонтали карточки одного ряда;
    // при большой вертикальной разнице линия была бы диагональю через всё дерево.
    if (Math.abs(a.top - b.top) > 12) return;
    // Линия брака идёт по вертикальной середине карточек, значок сидит на ней
    // ровно между двумя родителями — от него же спускается линия к детям.
    const y = Math.round((left.cy + right.cy) / 2);
    const x1 = left.left + left.w, x2 = right.left;
    if (x2 <= x1) return;
    parts.push(line(Math.round(x1) + 0.5, y + 0.5, Math.round(x2) + 0.5, y + 0.5));
    const mx = Math.round((x1 + x2) / 2);
    parts.push(homeMarriageBadge(mx, y));
    spouseBadge.set([aId, bId].sort().join('|'), { x: mx, y: y });
  });

  // Родители → дети.
  data.families.forEach(fam => {
    const parentBoxes = fam.parents.map(boxOf).filter(Boolean);
    const childBoxes = fam.children.map(boxOf).filter(Boolean);
    if (!parentBoxes.length || !childBoxes.length) return;

    // Если родителей двое и между ними нарисован значок колец, линии детей
    // выходят из самого значка: так видно, что дети общие для обоих.
    // Одинокий родитель и пара без значка отдают линию от нижнего края карточек.
    const pairKey = fam.parents.length === 2 ? [...fam.parents].sort().join('|') : null;
    const badge = pairKey ? spouseBadge.get(pairKey) : null;
    const anchorX = badge
      ? badge.x
      : Math.round(parentBoxes.reduce((sum, b) => sum + b.cx, 0) / parentBoxes.length);
    const anchorY = badge
      ? badge.y + 13
      : Math.max(...parentBoxes.map(b => b.bottom));
    const childTop = Math.min(...childBoxes.map(b => b.top));
    // Защита от аномалий в данных (ребёнок оказался выше родителя).
    if (childTop <= anchorY + 4) return;
    const busY = Math.round(anchorY + (childTop - anchorY) / 2);

    // По одной плавной линии на каждого ребёнка: вниз от родителей, скруглённый
    // поворот на уровень шины, скруглённый поворот вниз — вместо прямых углов.
    childBoxes.forEach(b => parts.push(homeElbowPath(anchorX, anchorY, Math.round(b.cx), b.top, busY)));
  });

  svg.setAttribute('width', canvas.scrollWidth);
  svg.setAttribute('height', canvas.scrollHeight);
  svg.innerHTML = parts.join('');
}

// Перерисовка связей при изменении ширины окна: карточки могут перенестись на другую строку.
let htLinksResizeFrame = null;
window.addEventListener('resize', () => {
  if (htLinksResizeFrame) cancelAnimationFrame(htLinksResizeFrame);
  htLinksResizeFrame = requestAnimationFrame(() => { homeApplyTreeLayout(); drawHomeTreeLinks(); });
});

// Семейный порядок рядов: каждое следующее поколение переставляется так, чтобы
// дети шли под своими родителями. Обходим сверху вниз, запоминая позицию каждого
// человека в его ряду, и сортируем блоки следующего ряда по позиции родителей.
// Блоки без родителей в дереве сохраняют свой относительный порядок и уходят вправо.
function homeOrderGenerations(levels, spouseMap, relationships) {
  const parentsOf = new Map();
  relationships.forEach(r => {
    if (r.relation_type !== 'parent') return;
    if (!parentsOf.has(r.to_person_id)) parentsOf.set(r.to_person_id, []);
    parentsOf.get(r.to_person_id).push(r.from_person_id);
  });

  // Строгое разделение по линиям.
  //
  // Каждому блоку (паре или одиночке) присваивается путь от корня: индекс его
  // корневой ветви, затем номер среди детей своего родительского блока, и так
  // вниз по поколениям. Ряд сортируется по этому пути посимвольно, поэтому
  // ветвь всегда занимает непрерывную полосу: потомки одной пары стоят подряд
  // и не перемежаются с чужими. Добавление человека раздвигает соседей внутри
  // своей полосы, но не перемешивает ветви.
  //
  // Прежняя сортировка считала среднюю позицию родителей: при одинаковых
  // средних блоки разных ветвей вставали вперемешку.
  // Старший слева, младший справа — правило для всего дерева.
  // Блок (пара или одиночка) представляет год рождения самого старшего в нём.
  // Человек без года уходит в конец своей группы.
  const clusterBirthYear = cluster => {
    let best = Infinity;
    cluster.forEach(person => {
      const year = parseInt(homeYearOf(person.birth_date), 10);
      if (Number.isFinite(year) && year < best) best = year;
    });
    return best;
  };

  const clusterKey = new Map();   // id человека → путь его блока
  const clusterOf = new Map();    // id человека → номер блока в своём ряду
  const result = [];

  levels.forEach(([gen, list], levelIdx) => {
    let clusters = homeBuildClusters(list, spouseMap);

    if (levelIdx === 0) {
      clusters = clusters
        .map((cluster, idx) => ({ cluster, idx }))
        .sort((a, b) => (clusterBirthYear(a.cluster) - clusterBirthYear(b.cluster)) || (a.idx - b.idx))
        .map(x => x.cluster);
      clusters.forEach((cluster, idx) => {
        cluster.forEach(person => clusterKey.set(person.id, [idx]));
      });
    } else {
      // Сколько детских блоков уже отдано каждому родительскому пути —
      // отсюда берётся номер блока среди своих братьев по ветви.
      const takenByParent = new Map();
      let orphanCounter = 0;
      let lastKnownKey = null;

      // Родительский путь каждого блока: самый левый из путей родителей.
      const pre = clusters.map((cluster, idx) => {
        let parentPath = null;
        cluster.forEach(person => {
          (parentsOf.get(person.id) || []).forEach(parentId => {
            const path = clusterKey.get(parentId);
            if (!path) return;
            if (!parentPath || comparePaths(path, parentPath) < 0) parentPath = path;
          });
        });
        return { cluster, idx, parentPath };
      });

      // Дети одних родителей выстраиваются по старшинству: старший слева,
      // младший справа. Переставляются только блоки с общим родительским
      // путём — порядок самих ветвей и блоков без родителей не меняется.
      // Человек без года рождения уходит в конец своей группы, чтобы
      // отсутствие даты не выбрасывало его в начало ряда.
      const groupSlots = new Map();
      pre.forEach((item, position) => {
        // Блоки без видимых родителей (родители свёрнуты или их нет в древе)
        // сортируются между собой — иначе братья в свёрнутом виде вставали
        // в произвольном порядке.
        const tag = item.parentPath ? item.parentPath.join('.') : '\u0000noparent';
        if (!groupSlots.has(tag)) groupSlots.set(tag, []);
        groupSlots.get(tag).push(position);
      });
      groupSlots.forEach(positions => {
        if (positions.length < 2) return;
        const items = positions.map(position => pre[position]);
        items.sort((a, b) =>
          (clusterBirthYear(a.cluster) - clusterBirthYear(b.cluster)) || (a.idx - b.idx));
        positions.forEach((position, i) => { pre[position] = items[i]; });
      });

      const keyed = pre.map(({ cluster, idx, parentPath }) => {
        let key;
        if (parentPath) {
          const tag = parentPath.join('.');
          const seat = takenByParent.get(tag) || 0;
          takenByParent.set(tag, seat + 1);
          key = parentPath.concat([seat]);
          lastKnownKey = key;
        } else if (lastKnownKey) {
          // Родителей в древе нет — остаёмся на своём месте, сразу за левым
          // соседом. Раньше такие блоки уезжали в конец ряда и выпадали из вида.
          key = lastKnownKey.concat([0.5]);
        } else {
          // Ряд начинается с блока без родителей: он и есть первая полоса.
          key = [-1, orphanCounter++];
        }
        return { cluster, key, idx };
      });

      keyed.sort((a, b) => comparePaths(a.key, b.key) || (a.idx - b.idx));
      clusters = keyed.map(k => k.cluster);
      keyed.forEach(k => k.cluster.forEach(person => clusterKey.set(person.id, k.key)));
    }

    clusters.forEach((cluster, idx) => cluster.forEach(person => clusterOf.set(person.id, idx)));
    result.push([gen, clusters]);
  });

  return result;
}

// Сравнение путей: посимвольно слева направо, короткий путь идёт раньше.
function comparePaths(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = i < a.length ? a[i] : -1;
    const y = i < b.length ? b[i] : -1;
    if (x !== y) return x - y;
  }
  return 0;
}

// Все связи конкретного человека — для панели профиля.
function homeRelationsOf(personId) {
  const byId = new Map(homeTree.people.map(p => [p.id, p]));
  const parents = [], children = [], spouses = [], siblings = [];
  homeTree.relationships.forEach(r => {
    if (r.relation_type === 'parent') {
      if (r.to_person_id === personId && byId.has(r.from_person_id)) parents.push({ relId: r.id, person: byId.get(r.from_person_id) });
      if (r.from_person_id === personId && byId.has(r.to_person_id)) children.push({ relId: r.id, person: byId.get(r.to_person_id) });
    } else if (r.relation_type === 'spouse') {
      if (r.from_person_id === personId && byId.has(r.to_person_id)) spouses.push({ relId: r.id, person: byId.get(r.to_person_id), marriageDate: r.marriage_date, marriagePlace: r.marriage_place, status: r.status });
      if (r.to_person_id === personId && byId.has(r.from_person_id)) spouses.push({ relId: r.id, person: byId.get(r.from_person_id), marriageDate: r.marriage_date, marriagePlace: r.marriage_place, status: r.status });
    } else if (r.relation_type === 'sibling') {
      if (r.from_person_id === personId && byId.has(r.to_person_id)) siblings.push({ relId: r.id, person: byId.get(r.to_person_id) });
      if (r.to_person_id === personId && byId.has(r.from_person_id)) siblings.push({ relId: r.id, person: byId.get(r.from_person_id) });
    }
  });
  return { parents, children, spouses, siblings };
}

// otherId становится <kind>-ом для anchorId (kind: parent | child | spouse | sibling)
async function homeLinkRelation(anchorId, otherId, kind) {
  let fromPersonId, toPersonId, relationType;
  if (kind === 'parent') { fromPersonId = otherId; toPersonId = anchorId; relationType = 'parent'; }
  else if (kind === 'child') { fromPersonId = anchorId; toPersonId = otherId; relationType = 'parent'; }
  else if (kind === 'spouse') { fromPersonId = anchorId; toPersonId = otherId; relationType = 'spouse'; }
  else { fromPersonId = anchorId; toPersonId = otherId; relationType = 'sibling'; }
  const res = await fetch('/api/trees/' + homeTree.treeId + '/relationships', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromPersonId, toPersonId, relationType })
  });
  if (!res.ok) throw new Error('LINK_FAILED');
  const created = await res.json();

  // Брат или сестра — это не только связь между двумя людьми: у них общие
  // родители. Без этих связей новый человек оказывался в верхнем ряду сам по
  // себе, потому что поколение считается по родителям.
  if (relationType === 'sibling') {
    const parents = homeTree.relationships
      .filter(r => r.relation_type === 'parent' && r.to_person_id === anchorId)
      .map(r => r.from_person_id);
    for (const parentId of parents) {
      await fetch('/api/trees/' + homeTree.treeId + '/relationships', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromPersonId: parentId, toPersonId: otherId, relationType: 'parent' })
      }).catch(() => {});
    }
  }
  return created;
}

// Детали брака (дата/место свадьбы, статус) — сохраняются прямо на связи «супруг».
async function homeSaveMarriageDetails(relationshipId, patch) {
  const res = await fetch('/api/trees/' + homeTree.treeId + '/relationships/' + relationshipId, {
    method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// Единый источник правды по гендерным типам добавления родственника —
// используется «призраками» на карточке, контекстным меню и клавиатурой.
const HOME_UI_KINDS = [
  { kind: 'father',   relationType: 'parent',  sex: 'male',   labelKey: 'ht-addrel-father',   ctxKey: 'ht-ctx-add-father',   emoji: '👨', group: 'top' },
  { kind: 'mother',   relationType: 'parent',  sex: 'female', labelKey: 'ht-addrel-mother',   ctxKey: 'ht-ctx-add-mother',   emoji: '👩', group: 'top' },
  { kind: 'son',      relationType: 'child',   sex: 'male',   labelKey: 'ht-addrel-son',      ctxKey: 'ht-ctx-add-son',      emoji: '👦', group: 'bottom' },
  { kind: 'daughter', relationType: 'child',   sex: 'female', labelKey: 'ht-addrel-daughter', ctxKey: 'ht-ctx-add-daughter', emoji: '👧', group: 'bottom' },
  { kind: 'brother',  relationType: 'sibling', sex: 'male',   labelKey: 'ht-addrel-brother',  ctxKey: 'ht-ctx-add-brother',  emoji: '👦', group: 'left' },
  { kind: 'sister',   relationType: 'sibling', sex: 'female', labelKey: 'ht-addrel-sister',   ctxKey: 'ht-ctx-add-sister',   emoji: '👧', group: 'left' },
  { kind: 'spouse',   relationType: 'spouse',  sex: null,     labelKey: 'ht-addrel-spouse',   ctxKey: 'ht-ctx-add-spouse',   emoji: '💍', group: 'right' },
  // Повторный брак. Появляется только после того, как задан первый партнёр,
  // и дальше остаётся всегда — браков может быть сколько угодно.
  { kind: 'partner2', relationType: 'spouse',  sex: null,     labelKey: 'ht-addrel-partner2', ctxKey: 'ht-addrel-partner2',  emoji: '💍', group: 'right', afterFirst: true, subKey: 'ht-addrel-partner2-sub' },
];
const HOME_GHOST_GROUP_ORDER = ['top', 'bottom', 'left', 'right'];
const HOME_UI_KIND_MAP = {};
HOME_UI_KINDS.forEach(d => { HOME_UI_KIND_MAP[d.kind] = d; });
const HOME_REL_LIST_KEY = { parent: 'parents', child: 'children', sibling: 'siblings', spouse: 'spouses' };

// Брата и сестру предлагаем всегда: их может быть сколько угодно, и скрывать
// кнопку после первого — значит запретить добавить второго. Отец, мать и супруг
// по-прежнему исчезают из подсказок, когда уже заполнены.
function homeUiKindAlwaysOffered(def) {
  // Брат, сестра, сын и дочь предлагаются всегда: их может быть сколько
  // угодно, и скрывать кнопку после первого — значит запретить второго.
  // Отец, мать и первый супруг по-прежнему исчезают, когда уже заполнены.
  return def.relationType === 'sibling' || def.relationType === 'child';
}

// Показывать ли тип в подсказках при текущем составе родни.
function homeUiKindOffered(rel, def) {
  const filled = homeUiKindFilledCount(rel, def);
  // «Другой партнёр» — наоборот: до первого брака его нет, после появляется
  // и больше не пропадает.
  if (def.afterFirst) return filled > 0;
  if (homeUiKindAlwaysOffered(def)) return true;
  return filled === 0;
}
function homeUiKindFilledCount(rel, def) {
  const list = rel[HOME_REL_LIST_KEY[def.relationType]];
  return def.sex ? list.filter(x => x.person.sex === def.sex).length : list.length;
}
function homeFirstOpenUiKind(rel, kinds) {
  return kinds.find(k => homeUiKindFilledCount(rel, HOME_UI_KIND_MAP[k]) === 0) || kinds[0];
}
// Пол новой карточки по умолчанию: из самого типа связи, а для супруга — противоположный
// полу выбранного человека (если он указан; иначе форма попросит выбрать вручную).
function homeDefaultSexForKind(kind, anchor) {
  const def = HOME_UI_KIND_MAP[kind];
  if (def.sex) return def.sex;
  if (anchor && anchor.sex === 'male') return 'female';
  if (anchor && anchor.sex === 'female') return 'male';
  return '';
}

function renderHomeTree() {
  const body = document.getElementById('homeTreeBody');
  if (!body) return;

  const { people, relationships, zoom, focusId, pan } = homeTree;
  const countEl = document.getElementById('homeTreeCount');
  if (countEl) countEl.textContent = people.length;
  const inviteBtn = document.getElementById('htNavInvite');
  if (inviteBtn) inviteBtn.disabled = homeTree.readOnly;

  if (!people.length) {
    body.innerHTML = '<p class="home-tree-msg">' + escapeHtml(t('ht-empty')) + '</p>';
    return;
  }

  const gen = computeHomeGenerations(people, relationships);
  const related = focusId ? homeRelatedTo(focusId, relationships) : null;
  const spouseMap = homeSpouseMap();

  // Ограничение по поколениям считается от первого внесённого в дерево человека
  // (самый ранний created_at), а не от того, кто сейчас выделен кликом.
  const anchor = homeFirstAddedPerson();
  let visiblePeople = people;
  // ------------------------------------------------------------------
  // Видимость древа: раскрытая линия и её глубина.
  //
  // Пилюли на карточке раскрывают линию этого человека: его родителей,
  // его самого с супругом и его детей. Прежняя раскрытая линия при этом
  // закрывается сама — второго нажатия не требуется. Повторное нажатие
  // на те же пилюли оставляет только семью: человека, супруга и детей.
  // Следующее нажатие возвращает линию, и так по кругу.
  //
  // Ползунок задаёт глубину относительно раскрытой линии, а не главного
  // лица древа: положение 1 — родители и дети, каждое следующее деление
  // добавляет по уровню вверх и вниз, 5+ снимает ограничение.
  // ------------------------------------------------------------------
  const lineDepth = homeSettings.genLimit >= 5 ? Infinity : homeSettings.genLimit;
  const lineRootId = (homeTree.lineFor && people.some(p => p.id === homeTree.lineFor))
    ? homeTree.lineFor
    : (anchor ? anchor.id : null);

  if (lineRootId) {
    const parentsUp = new Map();
    const childrenDown = new Map();
    relationships.forEach(r => {
      if (r.relation_type !== 'parent') return;
      if (!parentsUp.has(r.to_person_id)) parentsUp.set(r.to_person_id, []);
      parentsUp.get(r.to_person_id).push(r.from_person_id);
      if (!childrenDown.has(r.from_person_id)) childrenDown.set(r.from_person_id, []);
      childrenDown.get(r.from_person_id).push(r.to_person_id);
    });

    const visible = new Set([lineRootId]);

    // Вниз: дети, внуки и так далее в пределах глубины.
    const walkDown = (startId, limit) => {
      let level = [startId];
      let step = 0;
      while (level.length && step < limit) {
        const next = [];
        level.forEach(id => {
          (childrenDown.get(id) || []).forEach(child => {
            if (visible.has(child)) return;
            visible.add(child);
            next.push(child);
          });
        });
        level = next;
        step++;
      }
    };

    // Вверх: родители, деды и так далее в пределах глубины.
    const walkUp = (startId, limit) => {
      let level = [startId];
      let step = 0;
      while (level.length && step < limit) {
        const next = [];
        level.forEach(id => {
          (parentsUp.get(id) || []).forEach(parent => {
            if (visible.has(parent)) return;
            visible.add(parent);
            next.push(parent);
          });
        });
        level = next;
        step++;
      }
    };

    const depth = Number.isFinite(lineDepth) ? lineDepth : people.length;

    if (homeTree.lineMode === 'family') {
      // Только своя семья: человек, супруг и дети. Родители не показываются.
      walkDown(lineRootId, 1);
    } else {
      walkUp(lineRootId, depth);
      walkDown(lineRootId, depth);
      // Родные братья и сёстры — дети тех же родителей. Сами они входят
      // в линию, их потомство нет: иначе раскрытие линии тянуло бы за
      // собой семьи всех братьев целиком.
      (parentsUp.get(lineRootId) || []).forEach(parent => {
        (childrenDown.get(parent) || []).forEach(sibling => visible.add(sibling));
      });
    }

    // Супруг показывается только у корня выбранной линии: при выборе линии
    // мужа видна жена, при выборе её линии — муж. Раньше супруг добавлялся
    // к каждому видимому человеку, поэтому жена всплывала и там, где муж
    // попал в кадр лишь как чей-то брат или сын.
    // Пара родителей от этого не распадается: оба родителя попадают
    // в набор через обход вверх, а не через супружескую связь.
    (spouseMap.get(lineRootId) || new Set()).forEach(sp => visible.add(sp));

    visiblePeople = people.filter(p => visible.has(p.id));
  }

  const byGen = new Map();
  visiblePeople.forEach(p => {
    const g = gen.get(p.id) || 0;
    if (!byGen.has(g)) byGen.set(g, []);
    byGen.get(g).push(p);
  });
  const levels = [...byGen.entries()].sort((a, b) => a[0] - b[0]);
  const noName = t('ht-noname');

  function personCard(p) {
    const name     = homePersonName(p) || noName;
    const initials = name.split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2);
    const years    = [p.birth_date, p.death_date].filter(Boolean).join(' – ');
    const pct      = homeCompleteness(p);
    const tpl      = homeSettings.cardTemplate;
    const classes  = ['ht-person'];
    if (p.death_date) classes.push('has-died');
    if (p.death_date && homeSettings.dimDeceased) classes.push('deceased');
    if (tpl === 'compact') classes.push('tpl-compact');
    if (tpl === 'round') classes.push('tpl-round');
    if (tpl === 'detailed') classes.push('tpl-detailed');
    if (focusId === p.id) classes.push('focused');
    if (homeTree.ghostFor === p.id) classes.push('ghost-host');
    else if (related && !related.has(p.id)) classes.push('dimmed');
    if (htDragSourceId === p.id) classes.push('dragging');
    if (htDragOverId === p.id) classes.push('drag-over');

    // Плейсхолдеры «добавить родственника» показываем только у сфокусированной карточки
    // и только для тех типов связи (с учётом пола), которых у человека ещё нет.
    // Группируем по стороне (Отец+Мать вместе сверху, Сын+Дочь вместе снизу и т.д.), иначе при таком размере наезжали бы друг на друга.
    // Скрепка над карточкой: сворачивает и разворачивает ветвь предков этого
    // человека. Показывается только если родители в древе есть — иначе сворачивать нечего.
    // Пилюли есть у каждого, кому есть что раскрывать: родители или дети.
    // Цвет по полу — золотой у мужчин, розовый у женщин.
    const hasParents = relationships.some(r => r.relation_type === 'parent' && r.to_person_id === p.id);
    const hasChildren = relationships.some(r => r.relation_type === 'parent' && r.from_person_id === p.id);
    const isLineRoot = homeTree.lineFor === p.id;
    const sexClass = p.sex === 'female' ? ' female' : p.sex === 'male' ? ' male' : '';
    const collapseBtn = (hasParents || hasChildren)
      ? '<button type="button" class="ht-collapse' + sexClass + (isLineRoot ? ' collapsed' : '') + '"' +
        ' data-collapse="' + escapeHtml(p.id) + '"' +
        ' title="' + escapeHtml(t(isLineRoot ? 'ht-expand-tip' : 'ht-collapse-tip')) + '">' +
          '<span></span><span></span>' +
        '</button>'
      : '';

    let ghosts = '';
    if (homeTree.ghostFor === p.id && homeSettings.showGhosts && !homeTree.readOnly) {
      const rel = homeRelationsOf(p.id);
      ghosts = HOME_GHOST_GROUP_ORDER.map(group => {
        const defs = HOME_UI_KINDS.filter(def => def.group === group && homeUiKindOffered(rel, def));
        if (!defs.length) return '';
        const btns = defs.map(def =>
          '<button type="button" class="hti-ghost-btn" data-ghost-kind="' + def.kind + '" title="' + escapeHtml(t(def.labelKey)) + '">' +
            '<span class="hti-ghost-face">' + homeSilhouetteSvg(17) + '</span>' +
            '<span class="hti-ghost-body">' +
              '<span class="hti-ghost-text">' + escapeHtml(t(def.labelKey)) + '</span>' +
              (def.subKey ? '<span class="hti-ghost-sub">' + escapeHtml(t(def.subKey)) + '</span>' : '') +
            '</span>' +
          '</button>'
        ).join('');
        return '<div class="hti-ghost-group hti-ghost-group-' + group + '">' + btns + '</div>';
      }).join('');
    }

    // В кружок идёт миниатюра, а не оригинал: дерево масштабируется CSS-преобразованием,
    // и полноразмерный снимок при этом мылится, а при уменьшении даёт зернистость.
    // <img> вместо фона: растр изображения браузер пересчитывает, фон — нет.
    const avatarUrl = p.avatar_document_id ? '/api/trees/' + homeTree.treeId + '/documents/' + p.avatar_document_id + '/thumbnail' : null;
    const avatarHtml = avatarUrl
      ? '<div class="ht-avatar ht-avatar-photo"><img alt="" loading="lazy" draggable="false" src="' + avatarUrl + '" style="object-position:' + (p.avatar_offset_x || 50) + '% ' + (p.avatar_offset_y || 50) + '%;transform:scale(' + ((p.avatar_scale || 100) / 100) + ')"></div>'
      : '<div class="ht-avatar avatar-silhouette">' + homeSilhouetteSvg(20) + '</div>';

    // Значки состояния — отдельной строкой под данными, как на карточке MyHeritage.
    const hasDna = homeTree.dnaPersonIds.indexOf(p.id) !== -1;
    const dnaIcon = '<span class="ht-badge" title="' + escapeHtml(t('ht-dna-badge')) + '">' + escapeHtml(t('ht-dna-short')) + '</span>';
    const badgesHtml = hasDna ? '<div class="ht-badges ht-badges-corner">' + dnaIcon + '</div>' : '';

    // Карандаш — в правом нижнем углу карточки, корзина остаётся сверху.
    // Корзина с карточки убрана: удаление персоны доступно в форме
    // редактирования, где видно, что именно будет потеряно.
    const actionsHtml = (homeSettings.showEditIcon && !homeTree.readOnly)
      ? '<div class="hti-edit-corner">' +
          '<button type="button" class="hti-btn" data-role="edit" title="' + escapeHtml(t('ht-b-edit')) + '">✏️</button>' +
        '</div>'
      : '';

    // Язычок с плюсом под карточкой открывает меню подсказок.
    const addTabHtml = homeTree.readOnly
      ? ''
      : '<button type="button" class="ht-addtab" data-addtab="' + escapeHtml(p.id) + '"' +
        ' title="' + escapeHtml(t('ht-addrel-title')) + '">+</button>';

    // Компактный и круглый шаблоны — сознательно только фото и имя, вне зависимости от остальных переключателей.
    if (tpl === 'round') {
      // Компактная: фото слева, имя строкой; значок — в конце строки.
      // Круглая: значок кружком на краю фото.
      const roundBadge = (tpl === 'round' && hasDna)
        ? '<span class="ht-badge ht-badge-onavatar" title="' + escapeHtml(t('ht-dna-badge')) + '">' + escapeHtml(t('ht-dna-short')) + '</span>' : '';
      const inlineBadge = (tpl === 'compact' && hasDna)
        ? '<span class="ht-badge ht-badge-inline" title="' + escapeHtml(t('ht-dna-badge')) + '">' + escapeHtml(t('ht-dna-short')) + '</span>' : '';
      return '<div class="' + classes.join(' ') + '" data-person="' + escapeHtml(p.id) + '" draggable="true" role="button" tabindex="0">' +
               collapseBtn + actionsHtml +
               '<span class="ht-avatar-wrap">' + avatarHtml + roundBadge + '</span>' +
               '<span class="ht-name">' + escapeHtml(name) + '</span>' +
               inlineBadge +
               ghosts +
             '</div>';
    }

    const isDetailed = tpl === 'detailed';
    const maidenHtml = (isDetailed && p.maiden_name)
      ? '<span class="ht-maiden">' + escapeHtml(t('ht-tpl-maiden-prefix') + ' ' + p.maiden_name) + '</span>' : '';

    // Места рождения и смерти в карточке не показываются ни на каком масштабе —
    // они остаются в форме редактирования и в данных.
    const detailHtml = '';

    return '<div class="' + classes.join(' ') + '" data-person="' + escapeHtml(p.id) + '" draggable="true" role="button" tabindex="0">' +
             collapseBtn + actionsHtml +
             '<div class="ht-body">' +
               avatarHtml +
               '<div class="ht-text">' +
                 homeNameLines(p, name) +
                 maidenHtml +
                 (homeSettings.showYears ? homeLifeRows(p) : '') +
               '</div>' +
             '</div>' +
             badgesHtml +
             detailHtml +
             (homeSettings.showProgress ? '<div class="ht-progress" title="' + pct + '%"><span style="width:' + pct + '%"></span></div>' : '') +
             ghosts +
           '</div>';
  }

  const orderedLevels = homeOrderGenerations(levels, spouseMap, relationships);
  const html = orderedLevels.map(([, clusters], i) => {
    const clustersHtml = clusters.map(cluster =>
      '<div class="ht-cluster">' + cluster.map((p, pi) =>
        personCard(p) + (pi < cluster.length - 1 ? '<span class="ht-spouse-link"></span>' : '')
      ).join('') + '</div>'
    ).join('');
    return (i > 0 ? '<div class="ht-gap"></div>' : '') + '<div class="ht-gen">' + clustersHtml + '</div>';
  }).join('');

  body.innerHTML = '<div class="ht-canvas ' + homeZoomClass(zoom) +
                   '" id="htCanvas" style="transform:translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + (zoom / 100) + ')">' +
                   '<svg class="ht-links" xmlns="http://www.w3.org/2000/svg"></svg>' +

                   (homeTree.ghostFor
                     ? '<button type="button" class="ht-ghost-close-top" data-ghost-close="1">' +
                         escapeHtml(t('ht-ghost-close')) + '<span>✕</span></button>'
                     : '') +
                   html + '</div>';

  const ghostCloseBtn = document.querySelector('[data-ghost-close]');
  if (ghostCloseBtn) {
    ghostCloseBtn.addEventListener('click', e => {
      e.stopPropagation();
      homeTree.ghostFor = null;
      renderHomeTree();
    });
  }

  // Связи рисуются после вставки разметки — нужны фактические координаты карточек.
  homeTree.linkData = {
    families: homeBuildFamilies(visiblePeople, relationships),
    spousePairs: homeVisibleSpousePairs(visiblePeople, relationships)
  };
  homeApplyTreeLayout();
  drawHomeTreeLinks();

  // Клик по человеку — он становится фокусом (+ выделением), неродственники приглушаются.
  body.querySelectorAll('.ht-person').forEach(el => {
    const id = el.getAttribute('data-person');
    const activate = () => {
      homeTree.focusId = (homeTree.focusId === id) ? null : id;
      // Подсказки открываются по клику на карточку и держатся до крестика:
      // снятие фокуса или клик по фону их больше не закрывает.
      if (homeTree.focusId === id) homeTree.ghostFor = id;
      renderHomeTree();
    };
    el.addEventListener('click', e => {
      // Скрепка сворачивает ветвь предков и не должна выделять карточку.
      const collapseBtn = e.target.closest('[data-collapse]');
      if (collapseBtn) {
        e.stopPropagation();
        const pid = collapseBtn.getAttribute('data-collapse');
        // Нажатие на чужие пилюли сразу делает эту линию раскрытой —
        // предыдущая закрывается сама. Нажатие на пилюли уже раскрытой
        // линии переключает её между полным видом и одной семьёй.
        if (homeTree.lineFor === pid) {
          homeTree.lineMode = homeTree.lineMode === 'family' ? 'line' : 'family';
        } else {
          homeTree.lineFor = pid;
          homeTree.lineMode = 'line';
        }
        renderHomeTree();
        return;
      }
      if (e.target.closest('.hti-actions') || e.target.closest('.hti-edit-corner') ||
          e.target.closest('.hti-ghost-btn') || e.target.closest('[data-addtab]')) return;
      activate();
    });
    el.addEventListener('dblclick', e => { e.stopPropagation(); if (!homeTree.readOnly) homeOpenEditModal(id); });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
    el.querySelectorAll('.hti-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const role = btn.getAttribute('data-role');
        if (role === 'edit') homeOpenEditModal(id);
        else if (role === 'del') homeDeletePerson(id);
      });
    });
    const addTabBtn = el.querySelector('[data-addtab]');
    if (addTabBtn) {
      addTabBtn.addEventListener('click', e => {
        e.stopPropagation();
        homeTree.focusId = id;
        homeTree.ghostFor = id;
        renderHomeTree();
      });
    }
    el.querySelectorAll('.hti-ghost-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        homeOpenRelativeModal(id, btn.getAttribute('data-ghost-kind'));
      });
    });
    el.addEventListener('dragstart', e => { if (homeTree.readOnly) { e.preventDefault(); return; } e.dataTransfer.setData('text/plain', id); htDragSourceId = id; renderHomeTree(); });
    el.addEventListener('dragend', () => { htDragSourceId = null; htDragOverId = null; renderHomeTree(); });
    el.addEventListener('dragover', e => { if (homeTree.readOnly) return; e.preventDefault(); if (htDragOverId !== id) { htDragOverId = id; renderHomeTree(); } });
    el.addEventListener('drop', e => {
      e.preventDefault();
      if (homeTree.readOnly) return;
      const sourceId = e.dataTransfer.getData('text/plain');
      htDragOverId = null;
      if (sourceId && sourceId !== id) homeOpenRelationPicker(sourceId, id);
      else renderHomeTree();
    });
  });
}

function setHomeZoom(next) {
  homeTree.zoom = Math.min(180, Math.max(50, next));
  const val = document.getElementById('htZoomVal');
  if (val) val.textContent = homeTree.zoom + '%';
  renderHomeTree();
}

function homeResetView() {
  homeTree.zoom = 100;
  homeTree.pan = { x: 0, y: 0 };
  const val = document.getElementById('htZoomVal');
  if (val) val.textContent = '100%';
  renderHomeTree();
}

function homeShowToast(text, kind) {
  const old = document.querySelector('.hti-toast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'hti-toast' + (kind === 'success' ? ' success' : '');
  el.textContent = text;
  document.body.appendChild(el);
  if (htToastTimer) clearTimeout(htToastTimer);
  htToastTimer = setTimeout(() => el.remove(), kind === 'success' ? 1400 : 900);
}

// Поиск персоны среди уже загруженных людей дерева (без обращения к серверу).
// Совпадение — фокусирует найденного (тот же режим, что клик по карточке) и прокручивает к нему.
function homeSearchPerson(query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return;
  const match = homeTree.people.find(p => (homePersonName(p) || '').toLowerCase().includes(q));
  if (!match) { homeShowToast(t('ht-search-notfound')); return; }
  homeTree.focusId = match.id;
  renderHomeTree();
  requestAnimationFrame(() => {
    const el = document.querySelector('.ht-person[data-person="' + CSS.escape(match.id) + '"]');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  });
}

// Удаление аккаунта: два шага. Сначала запрашиваем у сервера список того,
// что будет стёрто, и показываем человеку числа. Удаление выполняется только
// вторым действием и только с вводом пароля — иначе чужой человек за открытым
// ноутбуком сотрёт весь архив одним нажатием.
async function openDeleteAccountModal() {
  let preview = null;
  try {
    const response = await fetch('/api/account/deletion-preview', { credentials: 'include' });
    if (!response.ok) throw new Error('PREVIEW_FAILED');
    preview = await response.json();
  } catch (error) {
    alert('Не удалось получить данные аккаунта. Попробуйте позже.');
    return;
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'acc-del-backdrop';

  const sharedWarning = preview.sharedWith > 0
    ? '<p class="acc-del-warn">Ваши древа открыты ещё ' + preview.sharedWith +
      ' пользователям. После удаления они потеряют к ним доступ.</p>'
    : '';

  const treeNames = (preview.treeNames || []).length
    ? '<div style="margin-top:8px;font-size:.78rem;color:#8fa8bd">' +
      (preview.treeNames || []).map(n => escapeHtml(n)).join(', ') + '</div>'
    : '';

  backdrop.innerHTML =
    '<div class="acc-del-card">' +
      '<h3>Удаление аккаунта</h3>' +
      '<p style="font-size:.84rem;line-height:1.6;margin:0">' +
        'Будет стёрто безвозвратно. Восстановить эти данные будет невозможно.' +
      '</p>' +
      '<div class="acc-del-list">' +
        'Древа: <strong>' + preview.trees + '</strong><br>' +
        'Персоны: <strong>' + preview.persons + '</strong><br>' +
        'Документы и сканы: <strong>' + preview.documents + '</strong><br>' +
        'ДНК-профили: <strong>' + preview.dnaProfiles + '</strong>' +
        treeNames +
      '</div>' +
      sharedWarning +
      '<label style="display:block;margin-top:14px;font-size:.8rem;color:#8fa8bd">' +
        'Введите пароль для подтверждения' +
        '<input type="password" data-acc-password autocomplete="current-password">' +
      '</label>' +
      '<div class="acc-del-err" data-acc-err hidden></div>' +
      '<div class="acc-del-actions">' +
        '<button type="button" class="acc-del-cancel" data-acc-cancel>Отмена</button>' +
        '<button type="button" class="acc-del-confirm" data-acc-confirm>Удалить навсегда</button>' +
      '</div>' +
    '</div>';

  document.body.appendChild(backdrop);

  const passwordField = backdrop.querySelector('[data-acc-password]');
  const errorBox = backdrop.querySelector('[data-acc-err]');
  const confirmBtn = backdrop.querySelector('[data-acc-confirm]');
  passwordField.focus();

  const close = () => backdrop.remove();
  backdrop.querySelector('[data-acc-cancel]').addEventListener('click', close);
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });

  const showError = text => {
    errorBox.textContent = text;
    errorBox.hidden = false;
    confirmBtn.disabled = false;
  };

  confirmBtn.addEventListener('click', async () => {
    const password = passwordField.value;
    if (!password) { showError('Введите пароль.'); return; }

    confirmBtn.disabled = true;
    errorBox.hidden = true;
    try {
      const response = await fetch('/api/account', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password })
      });
      if (response.status === 401) { showError('Неверный пароль.'); return; }
      if (!response.ok) { showError('Не удалось удалить аккаунт. Попробуйте позже.'); return; }
      close();
      window.location.href = '/';
    } catch (error) {
      showError('Сеть недоступна. Попробуйте позже.');
    }
  });
}

// Попапы «Внешний вид» (шаблон карточки) и «Настройки» (переключатели отображения).
// Открыт может быть только один; клик вне попапа закрывает оба.
function homeInitSettingsPanels() {
  const appearanceBtn   = document.getElementById('htNavAppearance');
  const appearancePanel = document.getElementById('htAppearancePanel');
  const settingsBtn     = document.getElementById('htNavSettings');
  const settingsPanel   = document.getElementById('htSettingsPanel');
  const treeBtn         = document.getElementById('htNavTree');
  const genPanel        = document.getElementById('htGenPanel');
  const inviteBtn       = document.getElementById('htNavInvite');
  const invitePanel     = document.getElementById('htInvitePanel');
  if (!appearanceBtn || !settingsBtn || !appearancePanel || !settingsPanel || !treeBtn || !genPanel || !inviteBtn || !invitePanel) return;

  function closeAll() { appearancePanel.hidden = true; settingsPanel.hidden = true; genPanel.hidden = true; invitePanel.hidden = true; }
  function toggle(panel) { const willOpen = panel.hidden; closeAll(); panel.hidden = !willOpen; }
  appearanceBtn.addEventListener('click', e => { e.stopPropagation(); toggle(appearancePanel); });
  settingsBtn.addEventListener('click', e => { e.stopPropagation(); toggle(settingsPanel); });
  treeBtn.addEventListener('click', e => { e.stopPropagation(); toggle(genPanel); });
  inviteBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (homeTree.readOnly) return; // выдавать доступ может только владелец дерева
    const willOpen = invitePanel.hidden;
    toggle(invitePanel);
    if (willOpen) homeLoadInviteList();
  });
  document.addEventListener('click', e => { if (!e.target.closest('.ht-popover-wrap')) closeAll(); });

  const personsBtn = document.getElementById('htNavPersons');
  if (personsBtn) personsBtn.addEventListener('click', () => { location.hash = 'persons'; });

  const radios = appearancePanel.querySelectorAll('input[name="htCardTpl"]');
  radios.forEach(r => {
    r.checked = (r.value === homeSettings.cardTemplate);
    r.addEventListener('change', () => {
      if (r.checked) { homeSettings.cardTemplate = r.value; homeSaveSettings(); renderHomeTree(); }
    });
  });

  const checkMap = {
    htSetGhosts: 'showGhosts', htSetEdit: 'showEditIcon', htSetYears: 'showYears',
    htSetPlace: 'showPlace', htSetDim: 'dimDeceased', htSetProgress: 'showProgress',
  };
  Object.keys(checkMap).forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const key = checkMap[id];
    el.checked = !!homeSettings[key];
    el.addEventListener('change', () => { homeSettings[key] = el.checked; homeSaveSettings(); renderHomeTree(); });
  });

  const genSlider = document.getElementById('htGenSlider');
  if (genSlider) {
    genSlider.value = homeSettings.genLimit;
    genSlider.addEventListener('input', () => {
      homeSettings.genLimit = parseInt(genSlider.value, 10);
      homeSaveSettings();
      renderHomeTree();
    });
  }
  const cousinsBox = document.getElementById('htSetCousins');
  if (cousinsBox) {
    cousinsBox.checked = homeSettings.showCousins;
    cousinsBox.addEventListener('change', () => {
      homeSettings.showCousins = cousinsBox.checked;
      homeSaveSettings();
      renderHomeTree();
    });
  }

  const resetBtn = document.getElementById('htSetReset');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      Object.assign(homeSettings, HOME_SETTINGS_DEFAULTS);
      homeSaveSettings();
      radios.forEach(r => { r.checked = (r.value === homeSettings.cardTemplate); });
      Object.keys(checkMap).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = !!homeSettings[checkMap[id]];
      });
      if (genSlider) genSlider.value = homeSettings.genLimit;
      if (cousinsBox) cousinsBox.checked = homeSettings.showCousins;
      renderHomeTree();
    });
  }

  const inviteInput = document.getElementById('htInviteEmail');
  const inviteSend  = document.getElementById('htInviteSend');
  if (inviteSend && inviteInput) {
    const submit = () => homeSendInvite(inviteInput.value, inviteInput, inviteSend);
    inviteSend.addEventListener('click', submit);
    inviteInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  }
}

// Список тех, кому уже выдан просмотр текущего дерева — обновляется при каждом открытии попапа.
async function homeLoadInviteList() {
  const listEl = document.getElementById('htInviteList');
  if (!listEl || !homeTree.treeId) return;
  listEl.textContent = '';
  try {
    const res = await fetch('/api/trees/' + homeTree.treeId + '/access', { credentials: 'include' });
    if (!res.ok) return;
    const { access } = await res.json();
    (access || []).forEach(a => {
      const row = document.createElement('div');
      row.className = 'ht-inv-item';
      const label = document.createElement('span');
      label.textContent = a.name ? (a.name + ' · ' + a.email) : a.email;
      const revokeBtn = document.createElement('button');
      revokeBtn.type = 'button';
      revokeBtn.textContent = t('ht-inv-revoke');
      revokeBtn.addEventListener('click', () => homeRevokeInvite(a.user_id));
      row.appendChild(label);
      row.appendChild(revokeBtn);
      listEl.appendChild(row);
    });
  } catch (e) { /* тихо — список не критичен для основной функции */ }
}

function homeShowInviteMsg(text, kind) {
  const msgEl = document.getElementById('htInviteMsg');
  if (!msgEl) return;
  msgEl.textContent = text;
  msgEl.className = 'ht-inv-msg' + (kind === 'success' ? ' success' : '');
  msgEl.hidden = false;
}

async function homeSendInvite(email, inputEl, btnEl) {
  const value = (email || '').trim();
  if (!value || !homeTree.treeId) return;
  btnEl.disabled = true;
  try {
    const res = await fetch('/api/trees/' + homeTree.treeId + '/access', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: value })
    });
    if (res.status === 201) {
      homeShowInviteMsg(t('ht-inv-sent'), 'success');
      if (inputEl) inputEl.value = '';
      homeLoadInviteList();
    } else if (res.status === 404) {
      homeShowInviteMsg(t('ht-inv-notfound'));
    } else if (res.status === 400) {
      homeShowInviteMsg(t('ht-inv-self'));
    } else {
      homeShowInviteMsg(t('ht-inv-error'));
    }
  } catch (e) {
    homeShowInviteMsg(t('ht-inv-error'));
  } finally {
    btnEl.disabled = false;
  }
}

async function homeRevokeInvite(userId) {
  if (!homeTree.treeId) return;
  try {
    await fetch('/api/trees/' + homeTree.treeId + '/access/' + userId, { method: 'DELETE', credentials: 'include' });
    homeLoadInviteList();
  } catch (e) { /* тихо */ }
}

function initHomeTreeControls() {
  const section = document.getElementById('homeTree');
  const body    = document.getElementById('homeTreeBody');
  if (!section || section.dataset.bound) return;
  section.dataset.bound = '1';

  homeInitPhotoInput();
  homeInitSettingsPanels();
  homeInitPersonsPage();

  const searchInput = document.getElementById('htSearchInput');
  if (searchInput) {
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); homeSearchPerson(searchInput.value); }
    });
    searchInput.addEventListener('input', () => {
      clearTimeout(htSearchTimer);
      const val = searchInput.value;
      if (val.trim().length < 2) return;
      htSearchTimer = setTimeout(() => homeSearchPerson(val), 400);
    });
  }

  // Масштаб простым колесом мыши — как в /app. Секция дерева занимает весь экран,
  // так что перехват прокрутки страницы над ней не мешает.
  section.addEventListener('wheel', e => {
    e.preventDefault();
    setHomeZoom(homeTree.zoom + (e.deltaY < 0 ? 10 : -10));
  }, { passive: false });

  // Панорама: зажатая ЛКМ на пустом фоне тянет древо. Клик по карточке — не панорама.
  body.addEventListener('mousedown', e => {
    if (e.button !== 0 || e.target.closest('.ht-person')) return;
    htPanState = { startX: e.clientX, startY: e.clientY, startPanX: homeTree.pan.x, startPanY: homeTree.pan.y, moved: false };
    body.classList.add('hti-panning');
    const canvas = document.getElementById('htCanvas');
    if (canvas) canvas.classList.add('no-transition');
    function move(ev) {
      if (!htPanState) return;
      const dx = ev.clientX - htPanState.startX, dy = ev.clientY - htPanState.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) htPanState.moved = true;
      homeTree.pan = { x: htPanState.startPanX + dx, y: htPanState.startPanY + dy };
      if (canvas) canvas.style.transform = 'translate(' + homeTree.pan.x + 'px,' + homeTree.pan.y + 'px) scale(' + (homeTree.zoom / 100) + ')';
    }
    function up() {
      // Клик по пустому фону (без перетаскивания) снимает выделение — не нужно попадать именно по карточке.
      const wasPlainClick = htPanState && !htPanState.moved;
      htPanState = null;
      body.classList.remove('hti-panning');
      if (canvas) canvas.classList.remove('no-transition');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      if (wasPlainClick && (homeTree.focusId || homeTree.ghostFor)) {
        homeTree.focusId = null;
        homeTree.ghostFor = null;
        renderHomeTree();
      }
    }
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
  body.addEventListener('dblclick', e => { if (!e.target.closest('.ht-person')) homeResetView(); });

  // Клавиатура активна, только пока курсор/фокус внутри секции дерева —
  // иначе стрелки начали бы перехватывать обычную прокрутку страницы.
  section.addEventListener('mouseenter', () => { htKeyboardActive = true; });
  section.addEventListener('mouseleave', () => { htKeyboardActive = false; });

  window.addEventListener('keydown', e => {
    if (!htKeyboardActive) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;
    if (e.key === 'Escape') {
      if (homeCloseTopOverlay()) return;
      homeTree.focusId = null; renderHomeTree(); return;
    }
    if (homeTree.focusId && !homeTree.readOnly) {
      const rel = homeRelationsOf(homeTree.focusId);
      if (/^[pP]$/.test(e.key)) return homeOpenRelativeModal(homeTree.focusId, homeFirstOpenUiKind(rel, ['father', 'mother']));
      if (/^[sS]$/.test(e.key)) return homeOpenRelativeModal(homeTree.focusId, 'spouse');
      if (/^[cC]$/.test(e.key)) return homeOpenRelativeModal(homeTree.focusId, homeFirstOpenUiKind(rel, ['son', 'daughter']));
      if (/^[bB]$/.test(e.key)) return homeOpenRelativeModal(homeTree.focusId, homeFirstOpenUiKind(rel, ['brother', 'sister']));
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) { e.preventDefault(); setHomeZoom(homeTree.zoom + 10); return homeShowToast(t('ht-hint-zoom-in')); }
    if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); setHomeZoom(homeTree.zoom - 10); return homeShowToast(t('ht-hint-zoom-out')); }
    if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); homeResetView(); return homeShowToast(t('ht-hint-zoom-reset')); }
    if ((e.ctrlKey || e.metaKey) && /^[dD]$/.test(e.key) && homeTree.focusId && !homeTree.readOnly) { e.preventDefault(); return homeDuplicatePerson(homeTree.focusId); }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); return homeMoveSelection(e.key); }
    if (e.key === 'Enter' && homeTree.focusId && !homeTree.readOnly) return homeOpenEditModal(homeTree.focusId);
    if (e.key === ' ' && homeTree.focusId) { e.preventDefault(); homeTree.pan = { x: 0, y: 0 }; renderHomeTree(); return homeShowToast(t('ht-hint-center')); }
    if (e.key === 'Home') { e.preventDefault(); return homeGoHome(); }
    if (/^[eE]$/.test(e.key) && homeTree.focusId && !homeTree.readOnly) return homeOpenEditModal(homeTree.focusId);
    if (e.key === 'F2' && homeTree.focusId && !homeTree.readOnly) return homeOpenEditModal(homeTree.focusId);
    if ((e.key === 'Delete' || e.key === 'Backspace') && homeTree.focusId && !homeTree.readOnly) return homeDeletePerson(homeTree.focusId);
  });
}

// Плоский список поколений в порядке отображения — для стрелочной навигации.
function homeFlatRows() {
  const gen = computeHomeGenerations(homeTree.people, homeTree.relationships);
  const byGen = new Map();
  homeTree.people.forEach(p => { const g = gen.get(p.id) || 0; if (!byGen.has(g)) byGen.set(g, []); byGen.get(g).push(p); });
  return [...byGen.entries()].sort((a, b) => a[0] - b[0]).map(([, list]) => list);
}
function homeFindPosition(rows, id) {
  for (let r = 0; r < rows.length; r++) { const c = rows[r].findIndex(p => p.id === id); if (c !== -1) return { row: r, col: c }; }
  return null;
}
function homeMoveSelection(key) {
  const rows = homeFlatRows();
  if (!homeTree.focusId) { const first = rows[0] && rows[0][0]; if (first) { homeTree.focusId = first.id; renderHomeTree(); } return; }
  const pos = homeFindPosition(rows, homeTree.focusId);
  if (!pos) return;
  let { row, col } = pos;
  if (key === 'ArrowLeft') col = Math.max(0, col - 1);
  else if (key === 'ArrowRight') col = Math.min((rows[row] || []).length - 1, col + 1);
  else if (key === 'ArrowUp') row = Math.max(0, row - 1);
  else if (key === 'ArrowDown') row = Math.min(rows.length - 1, row + 1);
  const targetRow = rows[row] || [];
  if (!targetRow.length) return;
  homeTree.focusId = targetRow[Math.min(col, targetRow.length - 1)].id;
  renderHomeTree();
}
function homeGoHome() {
  const gen = computeHomeGenerations(homeTree.people, homeTree.relationships);
  const home = homeTree.people.find(p => (gen.get(p.id) || 0) === 0) || homeTree.people[0];
  if (!home) return;
  homeTree.focusId = home.id;
  homeTree.pan = { x: 0, y: 0 };
  homeTree.zoom = 100;
  renderHomeTree();
  homeShowToast(t('ht-hint-home'));
}

// Закрывает самый «верхний» открытый попап/модалку (для Esc).
function homeCloseTopOverlay() {
  const ctx = document.querySelector('.hti-ctx-menu');
  if (ctx) { ctx.remove(); return true; }
  const overlay = document.querySelector('.hti-backdrop');
  if (overlay) { overlay.remove(); return true; }
  return false;
}

// ── Всплывающие меню, модалки и панель профиля для интерактивного дерева ──

function homeCloseAllOverlays() {
  document.querySelectorAll('.hti-ctx-menu, .hti-backdrop').forEach(el => el.remove());
}

function homeOpenContextMenu(x, y, personId) {
  homeCloseAllOverlays();
  const p = homeTree.people.find(pp => pp.id === personId);
  if (!p) return;
  const left = Math.min(x, window.innerWidth - 240);
  const top  = Math.min(y, window.innerHeight - 360);
  const el = document.createElement('div');
  el.className = 'hti-ctx-menu';
  el.style.left = left + 'px';
  el.style.top = top + 'px';
  const rel = homeRelationsOf(personId);
  const relButtons = HOME_UI_KINDS.filter(def => homeUiKindOffered(rel, def)).map(def =>
    '<button type="button" class="hti-ctx-item" data-act="' + def.kind + '">➕ ' + escapeHtml(t(def.ctxKey)) + '</button>'
  ).join('');
  el.innerHTML =
    '<button type="button" class="hti-ctx-item" data-act="edit">✏️ ' + escapeHtml(t('ht-ctx-edit')) + '</button>' +
    '<div class="hti-ctx-sep"></div>' +
    relButtons +
    '<div class="hti-ctx-sep"></div>' +
    '<button type="button" class="hti-ctx-item" data-act="photo">📷 ' + escapeHtml(t('ht-ctx-photo')) + '</button>' +
    '<div class="hti-ctx-sep"></div>' +
    '<button type="button" class="hti-ctx-item" disabled>✉️ ' + escapeHtml(t('ht-ctx-invite')) + '<span class="hti-soon">' + escapeHtml(t('ht-soon')) + '</span></button>' +
    '<button type="button" class="hti-ctx-item" disabled>📎 ' + escapeHtml(t('ht-ctx-records')) + '<span class="hti-soon">' + escapeHtml(t('ht-soon')) + '</span></button>' +
    '<button type="button" class="hti-ctx-item" disabled>🔗 ' + escapeHtml(t('ht-ctx-matches')) + '<span class="hti-soon">' + escapeHtml(t('ht-soon')) + '</span></button>' +
    '<div class="hti-ctx-sep"></div>' +
    '<button type="button" class="hti-ctx-item" data-act="delete" style="color:#e8918c">🗑️ ' + escapeHtml(t('ht-ctx-delete')) + '</button>';
  document.body.appendChild(el);
  el.addEventListener('mousedown', e => e.stopPropagation());
  el.addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    el.remove();
    if (act === 'edit') homeOpenEditModal(personId);
    else if (act === 'photo') homeTriggerPhotoUpload(personId);
    else if (act === 'delete') homeDeletePerson(personId);
    else homeOpenRelativeModal(personId, act); // father|mother|son|daughter|brother|sister|spouse
  });
  setTimeout(() => window.addEventListener('mousedown', function onOutside() { el.remove(); window.removeEventListener('mousedown', onOutside); }), 0);
}

function homeOpenRelativeModal(anchorId, kind) {
  homeCloseAllOverlays();
  const anchor = homeTree.people.find(p => p.id === anchorId);
  const def = HOME_UI_KIND_MAP[kind];
  if (!anchor || !def) return;
  const defaultSex = homeDefaultSexForKind(kind, anchor);
  // Ребёнок, вносимый со стороны отца, получает его фамилию.
  // От матери фамилия не подставляется — поле остаётся пустым.
  const defaultSurname =
    (def.relationType === 'child' && anchor.sex === 'male' && anchor.surname)
      ? anchor.surname
      : '';
  const backdrop = document.createElement('div');
  backdrop.className = 'hti-backdrop';
  backdrop.innerHTML =
    '<div class="hti-card" style="width:min(600px,100%);max-height:90vh;overflow-y:auto">' +
      '<button type="button" class="hti-close" data-close>✕</button>' +
      '<h3>' + escapeHtml(t('ht-addrel-title')) + ' ' + escapeHtml(homePersonName(anchor) || t('ht-noname')) + ' — ' + escapeHtml(t(def.labelKey)) + '</h3>' +
      '<div class="hti-err" data-err hidden></div>' +
      '<div class="hti-grid2">' +
        '<label>' + escapeHtml(t('ht-f-firstname')) + '<input type="text" data-f="given" autofocus></label>' +
        '<label>' + escapeHtml(t('ht-f-patronymic')) + '<input type="text" data-f="patronymic"></label>' +
        '<label>' + escapeHtml(t('ht-f-lastname')) + '<input type="text" data-f="surname" value="' + escapeHtml(defaultSurname) + '"></label>' +
      '</div>' +
      '<label>' + escapeHtml(t('ht-f-sex')) +
        '<div class="hti-sex-toggle">' +
          '<button type="button" class="hti-sex-btn' + (defaultSex === 'male' ? ' active' : '') + '" data-sex="male">' + escapeHtml(t('ht-sex-male')) + '</button>' +
          '<button type="button" class="hti-sex-btn' + (defaultSex === 'female' ? ' active' : '') + '" data-sex="female">' + escapeHtml(t('ht-sex-female')) + '</button>' +
        '</div>' +
      '</label>' +
      '<label>' + escapeHtml(t('ht-f-birthdate')) +
        '<div class="hti-date-with-precision">' +
          '<input type="text" data-f="birthDate" placeholder="1890">' +
          '<select data-precision>' +
            '<option value="exact">' + escapeHtml(t('ht-date-exact')) + '</option>' +
            '<option value="approx">' + escapeHtml(t('ht-date-approx')) + '</option>' +
          '</select>' +
        '</div>' +
      '</label>' +
      '<label>' + escapeHtml(t('ht-f-birthplace')) + '<input type="text" data-f="birthPlace"></label>' +
      '<label>' + escapeHtml(t('ht-living-status')) +
        '<div class="hti-sex-toggle">' +
          '<button type="button" class="hti-sex-btn active" data-living="living">' + escapeHtml(t('ht-living-alive')) + '</button>' +
          '<button type="button" class="hti-sex-btn" data-living="deceased">' + escapeHtml(t('ht-living-deceased')) + '</button>' +
        '</div>' +
      '</label>' +
      '<div class="hti-grid2" data-death-fields hidden>' +
        '<label>' + escapeHtml(t('ht-f-deathdate')) + '<input type="text" data-f="deathDate" placeholder="1960"></label>' +
        '<label>' + escapeHtml(t('ht-f-deathplace')) + '<input type="text" data-f="deathPlace"></label>' +
      '</div>' +
      '<div class="hti-actions-row">' +
        '<button type="button" class="hti-btn-secondary" data-close>' + escapeHtml(t('ht-b-cancel')) + '</button>' +
        '<button type="button" class="hti-btn-primary" data-submit>' + escapeHtml(t('ht-b-create')) + '</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(backdrop);
  let selectedSex = defaultSex;
  backdrop.querySelectorAll('[data-sex]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedSex = btn.getAttribute('data-sex');
      backdrop.querySelectorAll('[data-sex]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });
  let selectedLiving = 'living';
  const deathFieldsBox = backdrop.querySelector('[data-death-fields]');
  backdrop.querySelectorAll('[data-living]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedLiving = btn.getAttribute('data-living');
      backdrop.querySelectorAll('[data-living]').forEach(b => b.classList.toggle('active', b === btn));
      deathFieldsBox.hidden = selectedLiving !== 'deceased';
    });
  });
  const close = () => backdrop.remove();
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  backdrop.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  const submitBtn = backdrop.querySelector('[data-submit]');
  const errBox = backdrop.querySelector('[data-err]');
  submitBtn.addEventListener('click', async () => {
    const given = backdrop.querySelector('[data-f="given"]').value.trim();
    const surname = backdrop.querySelector('[data-f="surname"]').value.trim();
    const birthDate = backdrop.querySelector('[data-f="birthDate"]').value.trim();
    const birthPlace = backdrop.querySelector('[data-f="birthPlace"]').value.trim();
    errBox.hidden = true;
    if (!given) { errBox.textContent = t('ht-v-name'); errBox.hidden = false; return; }
    submitBtn.disabled = true; submitBtn.textContent = t('ht-b-saving');
    try {
      const res = await fetch('/api/trees/' + homeTree.treeId + '/people', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          givenName: given, surname: surname || undefined,
          patronymic: backdrop.querySelector('[data-f="patronymic"]').value.trim() || undefined,
          sex: selectedSex || undefined,
          birthDate: birthDate || undefined, birthDatePrecision: backdrop.querySelector('[data-precision]').value, birthPlace: birthPlace || undefined,
          livingStatus: selectedLiving,
          deathDate: selectedLiving === 'deceased' ? (backdrop.querySelector('[data-f="deathDate"]').value.trim() || undefined) : undefined,
          deathPlace: selectedLiving === 'deceased' ? (backdrop.querySelector('[data-f="deathPlace"]').value.trim() || undefined) : undefined
        })
      });
      if (!res.ok) throw new Error('CREATE_FAILED');
      const { person } = await res.json();
      await homeLinkRelation(anchorId, person.id, def.relationType);
      close();
      await loadHomeTree();
      homeShowToast(t('ht-hint-linked'), 'success');
    } catch (e) {
      errBox.textContent = t('ht-x-error') + e.message;
      errBox.hidden = false;
      submitBtn.disabled = false; submitBtn.textContent = t('ht-b-create');
    }
  });
}

function homeOpenRelationPicker(sourceId, targetId) {
  homeCloseAllOverlays();
  const source = homeTree.people.find(p => p.id === sourceId);
  const target = homeTree.people.find(p => p.id === targetId);
  if (!source || !target) return;
  const choices = [
    ['parent', t('ht-relpick-parent')], ['spouse', t('ht-relpick-spouse')],
    ['child', t('ht-relpick-child')], ['sibling', t('ht-relpick-sibling')]
  ];
  const backdrop = document.createElement('div');
  backdrop.className = 'hti-backdrop';
  backdrop.innerHTML =
    '<div class="hti-card" style="width:min(400px,100%)">' +
      '<button type="button" class="hti-close" data-close>✕</button>' +
      '<h3>' + escapeHtml(t('ht-relpick-title')) + '</h3>' +
      '<div class="hti-err" data-err hidden></div>' +
      choices.map(([kind, label]) =>
        '<button type="button" class="hti-relpick-choice" data-kind="' + kind + '">' +
          escapeHtml((homePersonName(source) || t('ht-noname')) + ' ' + label + ' ' + (homePersonName(target) || t('ht-noname'))) +
        '</button>'
      ).join('') +
    '</div>';
  document.body.appendChild(backdrop);
  const close = () => { backdrop.remove(); renderHomeTree(); };
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  backdrop.querySelector('[data-close]').addEventListener('click', close);
  const errBox = backdrop.querySelector('[data-err]');
  backdrop.querySelectorAll('[data-kind]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await homeLinkRelation(targetId, sourceId, btn.getAttribute('data-kind'));
        backdrop.remove();
        await loadHomeTree();
        homeShowToast(t('ht-hint-linked'), 'success');
      } catch (e) {
        errBox.textContent = t('ht-x-error') + e.message;
        errBox.hidden = false;
      }
    });
  });
}

function homeOpenEditModal(personId) {
  homeCloseAllOverlays();
  const p = homeTree.people.find(pp => pp.id === personId);
  if (!p) return;
  const rel = homeRelationsOf(p.id);
  const hasAny = rel.parents.length || rel.children.length || rel.spouses.length || rel.siblings.length;
  const isDeceased = p.living_status === 'deceased' || !!p.death_date;
  const birthRaw = p.birth_date || '';
  const birthParts = homeSplitDate(birthRaw);

  function relGroup(title, items) {
    if (!items.length) return '';
    return '<div class="hti-rel-group"><h5>' + escapeHtml(title) + '</h5>' +
      items.map(({ relId, person: rp }) => {
        const initials = (homePersonName(rp) || '?').split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2);
        return '<div class="hti-rel-chip">' +
          '<span class="hti-mini-avatar">' + escapeHtml(initials) + '</span>' +
          '<button type="button" class="hti-rel-name" data-goto="' + escapeHtml(rp.id) + '">' + escapeHtml(homePersonName(rp) || t('ht-noname')) + '</button>' +
          '<button type="button" data-unlink="' + escapeHtml(relId) + '">✕</button>' +
        '</div>';
      }).join('') +
    '</div>';
  }

  function spouseGroup(items) {
    if (!items.length) return '';
    return '<div class="hti-rel-group"><h5>' + escapeHtml(t('ht-rel-spouses')) + '</h5>' +
      items.map(({ relId, person: rp, marriageDate, marriagePlace, status }) => {
        const initials = (homePersonName(rp) || '?').split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2);
        return '<div class="hti-spouse-chip" data-spouse-rel="' + escapeHtml(relId) + '">' +
          '<div class="hti-rel-chip">' +
            '<span class="hti-mini-avatar">' + escapeHtml(initials) + '</span>' +
            '<button type="button" class="hti-rel-name" data-goto="' + escapeHtml(rp.id) + '">' + escapeHtml(homePersonName(rp) || t('ht-noname')) + '</button>' +
            '<button type="button" data-unlink="' + escapeHtml(relId) + '">✕</button>' +
          '</div>' +
          '<div class="hti-marriage-fields">' +
            '<input type="text" data-marriage-date placeholder="' + escapeHtml(t('ht-marriage-date')) + '" value="' + escapeHtml(marriageDate || '') + '">' +
            '<input type="text" data-marriage-place placeholder="' + escapeHtml(t('ht-marriage-place')) + '" value="' + escapeHtml(marriagePlace || '') + '">' +
            '<select data-marriage-status>' +
              '<option value=""' + (!status ? ' selected' : '') + '>' + escapeHtml(t('ht-marriage-status-none')) + '</option>' +
              '<option value="married"' + (status === 'married' ? ' selected' : '') + '>' + escapeHtml(t('ht-marriage-status-married')) + '</option>' +
              '<option value="divorced"' + (status === 'divorced' ? ' selected' : '') + '>' + escapeHtml(t('ht-marriage-status-divorced')) + '</option>' +
              '<option value="widowed"' + (status === 'widowed' ? ' selected' : '') + '>' + escapeHtml(t('ht-marriage-status-widowed')) + '</option>' +
            '</select>' +
          '</div>' +
        '</div>';
      }).join('') +
    '</div>';
  }

  const avatarUrl = p.avatar_document_id ? '/api/trees/' + homeTree.treeId + '/documents/' + p.avatar_document_id + '/thumbnail' : null;
  const avatarHtml = avatarUrl
    ? '<div class="ht-avatar ht-avatar-photo hti-avatar-lg"><img alt="" loading="lazy" draggable="false" src="' + avatarUrl + '" style="object-position:' + (p.avatar_offset_x || 50) + '% ' + (p.avatar_offset_y || 50) + '%;transform:scale(' + ((p.avatar_scale || 100) / 100) + ')"></div>'
    : '<div class="ht-avatar avatar-silhouette hti-avatar-lg">' + homeSilhouetteSvg(30) + '</div>';

  const overlay = document.createElement('div');
  overlay.className = 'hti-backdrop';
  overlay.innerHTML =
    '<div class="hti-card hti-edit-card" style="width:min(820px,100%);max-height:90vh;overflow-y:auto">' +
      '<button type="button" class="hti-close" data-close>✕</button>' +
      '<div class="hti-edit-layout">' +
      '<aside class="hti-edit-aside">' +
        avatarHtml +
        '<div class="hti-edit-aside-name">' + escapeHtml(homePersonName(p) || t('ht-noname')) + '</div>' +
        '<div class="hti-edit-aside-years">' + escapeHtml(homeYearOf(p.birth_date)) + '</div>' +
        '<div class="hti-avatar-actions">' +
          '<button type="button" class="hti-btn-secondary" data-photo>📷 ' + escapeHtml(t('ht-b-photo')) + '</button>' +
          (avatarUrl ? '<button type="button" class="hti-btn-secondary" data-crop>✂️ ' + escapeHtml(t('ht-b-crop-photo')) + '</button>' : '') +
        '</div>' +
      '</aside>' +
      '<div class="hti-edit-main">' +
      '<h3>' + escapeHtml(t('ht-edit-title')) + '</h3>' +
      '<div class="hti-err" data-err hidden></div>' +
      '<div class="hti-grid2">' +
        '<label>' + escapeHtml(t('ht-f-firstname')) + '<input type="text" data-f="given" value="' + escapeHtml(p.given_name || '') + '" autofocus></label>' +
        '<label>' + escapeHtml(t('ht-f-patronymic')) + '<input type="text" data-f="patronymic" value="' + escapeHtml(p.patronymic || '') + '"></label>' +
        '<label>' + escapeHtml(t('ht-f-lastname')) + '<input type="text" data-f="surname" value="' + escapeHtml(p.surname || '') + '"></label>' +
      '</div>' +
      '<label>' + escapeHtml(t('ht-f-sex')) +
        '<div class="hti-sex-toggle">' +
          '<button type="button" class="hti-sex-btn' + (p.sex === 'male' ? ' active' : '') + '" data-sex="male">' + escapeHtml(t('ht-sex-male')) + '</button>' +
          '<button type="button" class="hti-sex-btn' + (p.sex === 'female' ? ' active' : '') + '" data-sex="female">' + escapeHtml(t('ht-sex-female')) + '</button>' +
        '</div>' +
      '</label>' +
      '<label>' + escapeHtml(t('ht-f-birthdate')) +
        '<div class="hti-date-with-precision">' +
          '<select data-precision>' +
            '<option value="exact"' + (p.birth_date_precision !== 'approx' ? ' selected' : '') + '>' + escapeHtml(t('ht-date-exact')) + '</option>' +
            '<option value="approx"' + (p.birth_date_precision === 'approx' ? ' selected' : '') + '>' + escapeHtml(t('ht-date-approx')) + '</option>' +
          '</select>' +
          homeDayOptions(birthParts.day) +
          homeMonthOptions(birthParts.month) +
          '<input type="text" data-bd-year value="' + escapeHtml(birthParts.year) + '" placeholder="1890" style="width:74px">' +
        '</div>' +
      '</label>' +
      '<label>' + escapeHtml(t('ht-f-birthplace')) + '<input type="text" data-f="birthPlace" value="' + escapeHtml(p.birth_place || '') + '"></label>' +
      '<hr class="hti-edit-sep">' +
      '<label>' + escapeHtml(t('ht-living-status')) +
        '<div class="hti-sex-toggle">' +
          '<button type="button" class="hti-sex-btn' + (!isDeceased ? ' active' : '') + '" data-living="living">' + escapeHtml(t('ht-living-alive')) + '</button>' +
          '<button type="button" class="hti-sex-btn' + (isDeceased ? ' active' : '') + '" data-living="deceased">' + escapeHtml(t('ht-living-deceased')) + '</button>' +
        '</div>' +
      '</label>' +
      '<div class="hti-grid2" data-death-fields' + (isDeceased ? '' : ' hidden') + '>' +
        '<label>' + escapeHtml(t('ht-f-deathdate')) + '<input type="text" data-f="deathDate" value="' + escapeHtml(p.death_date || '') + '" placeholder="1960"></label>' +
        '<label>' + escapeHtml(t('ht-f-deathplace')) + '<input type="text" data-f="deathPlace" value="' + escapeHtml(p.death_place || '') + '"></label>' +
      '</div>' +
      '<div class="hti-actions-row">' +
        '<button type="button" class="hti-btn-secondary" data-close>' + escapeHtml(t('ht-b-cancel')) + '</button>' +
        '<button type="button" class="hti-btn-primary" data-submit>' + escapeHtml(t('ht-b-save')) + '</button>' +
      '</div>' +
      (rel.spouses.length ? '<hr class="hti-edit-sep">' + spouseGroup(rel.spouses) : '') +
      '<div class="hti-panel-actions">' +
        (homeTree.rootPersonId === p.id
          ? '<button type="button" class="hti-btn-secondary" disabled>' + escapeHtml(t('ht-root-current')) + '</button>'
          : '<button type="button" class="hti-btn-secondary" data-set-root>' + escapeHtml(t('ht-root-set')) + '</button>') +
        '<button type="button" class="hti-btn-secondary" data-delete style="color:#e8918c">🗑️ ' + escapeHtml(t('ht-b-delete')) + '</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(overlay);
  const backdrop = overlay; // совместимость с остальным кодом ниже (close/click-outside)

  const setRootBtn = backdrop.querySelector('[data-set-root]');
  if (setRootBtn) {
    setRootBtn.addEventListener('click', async () => {
      setRootBtn.disabled = true;
      try {
        const res = await fetch('/api/trees/' + homeTree.treeId, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ rootPersonId: p.id })
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        homeTree.rootPersonId = p.id;
        homeTree.focusId = p.id;
        backdrop.remove();
        renderHomeTree();
        homeShowToast(t('ht-root-done'), 'success');
      } catch (err) {
        setRootBtn.disabled = false;
        homeShowToast(t('ht-root-failed'));
      }
    });
  }

  let selectedSex = p.sex || '';
  backdrop.querySelectorAll('[data-sex]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedSex = btn.getAttribute('data-sex');
      backdrop.querySelectorAll('[data-sex]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });
  let selectedLiving = isDeceased ? 'deceased' : 'living';
  const deathFieldsBox = backdrop.querySelector('[data-death-fields]');
  backdrop.querySelectorAll('[data-living]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedLiving = btn.getAttribute('data-living');
      backdrop.querySelectorAll('[data-living]').forEach(b => b.classList.toggle('active', b === btn));
      deathFieldsBox.hidden = selectedLiving !== 'deceased';
    });
  });
  backdrop.querySelectorAll('[data-spouse-rel]').forEach(chip => {
    const relId = chip.getAttribute('data-spouse-rel');
    function save(patch) { homeSaveMarriageDetails(relId, patch).catch(e => homeShowToast(t('ht-x-error') + e.message)); }
    chip.querySelector('[data-marriage-date]').addEventListener('blur', e => save({ marriageDate: e.target.value.trim() }));
    chip.querySelector('[data-marriage-place]').addEventListener('blur', e => save({ marriagePlace: e.target.value.trim() }));
    chip.querySelector('[data-marriage-status]').addEventListener('change', e => save({ status: e.target.value || null }));
  });
  const close = () => backdrop.remove();
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  backdrop.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  backdrop.querySelector('[data-photo]').addEventListener('click', () => homeTriggerPhotoUpload(p.id));
  const cropBtn = backdrop.querySelector('[data-crop]');
  if (cropBtn) cropBtn.addEventListener('click', () => { close(); homeCropExistingAvatar(p.id); });
  backdrop.querySelector('[data-delete]').addEventListener('click', () => homeDeletePerson(p.id));
  backdrop.querySelectorAll('[data-goto]').forEach(btn => btn.addEventListener('click', () => { close(); homeTree.focusId = btn.getAttribute('data-goto'); renderHomeTree(); }));
  backdrop.querySelectorAll('[data-unlink]').forEach(btn => btn.addEventListener('click', () => homeUnlinkRelation(btn.getAttribute('data-unlink'))));
  const submitBtn = backdrop.querySelector('[data-submit]');
  const errBox = backdrop.querySelector('[data-err]');
  submitBtn.addEventListener('click', async () => {
    const given = backdrop.querySelector('[data-f="given"]').value.trim();
    errBox.hidden = true;
    if (!given) { errBox.textContent = t('ht-v-name'); errBox.hidden = false; return; }
    submitBtn.disabled = true; submitBtn.textContent = t('ht-b-saving');
    try {
      const res = await fetch('/api/trees/' + homeTree.treeId + '/people/' + personId, {
        method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          givenName: given,
          surname: backdrop.querySelector('[data-f="surname"]').value.trim(),
          patronymic: backdrop.querySelector('[data-f="patronymic"]').value.trim(),
          sex: selectedSex || null,
          livingStatus: selectedLiving,
          // Если поля даты не трогали, отправляем исходную строку как есть.
          // Иначе «ок. 1787» или «27 авг. 1966» потеряли бы при разборе
          // либо оговорку, либо день с месяцем.
          birthDate: (function () {
            const day = backdrop.querySelector('[data-bd-day]').value;
            const month = backdrop.querySelector('[data-bd-month]').value;
            const year = backdrop.querySelector('[data-bd-year]').value.trim();
            if (day === birthParts.day && month === birthParts.month && year === birthParts.year) {
              return birthRaw;
            }
            return homeJoinDate(day, month, year);
          })(),
          birthDatePrecision: backdrop.querySelector('[data-precision]').value,
          birthPlace: backdrop.querySelector('[data-f="birthPlace"]').value.trim(),
          deathDate: selectedLiving === 'deceased' ? backdrop.querySelector('[data-f="deathDate"]').value.trim() : '',
          deathPlace: selectedLiving === 'deceased' ? backdrop.querySelector('[data-f="deathPlace"]').value.trim() : ''
        })
      });
      if (!res.ok) throw new Error('SAVE_FAILED');
      close();
      await loadHomeTree();
      homeShowToast(t('ht-hint-saved'), 'success');
    } catch (e) {
      errBox.textContent = t('ht-x-error') + e.message;
      errBox.hidden = false;
      submitBtn.disabled = false; submitBtn.textContent = t('ht-b-save');
    }
  });
}

async function homeDeletePerson(id) {
  homeCloseAllOverlays();
  if (!window.confirm(t('ht-c-person'))) return;
  const res = await fetch('/api/trees/' + homeTree.treeId + '/people/' + id, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) { homeShowToast(t('ht-x-error') + 'HTTP ' + res.status); return; }
  if (homeTree.focusId === id) homeTree.focusId = null;
  await loadHomeTree();
  homeShowToast(t('ht-hint-deleted'), 'success');
}

async function homeDuplicatePerson(id) {
  const p = homeTree.people.find(pp => pp.id === id);
  if (!p) return;
  const res = await fetch('/api/trees/' + homeTree.treeId + '/people', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ givenName: p.given_name || '?', surname: p.surname || undefined, birthDate: p.birth_date || undefined, birthPlace: p.birth_place || undefined })
  });
  if (!res.ok) { homeShowToast(t('ht-x-error') + 'HTTP ' + res.status); return; }
  const { person } = await res.json();
  await loadHomeTree();
  homeShowToast(t('ht-hint-duplicated'), 'success');
  homeOpenRelationPicker(person.id, id);
}

function homeTriggerPhotoUpload(personId) {
  homeCloseAllOverlays();
  htPhotoTargetId = personId;
  const input = document.getElementById('htPhotoInput');
  if (input) input.click();
}
function homeCropExistingAvatar(personId) {
  const p = homeTree.people.find(pp => pp.id === personId);
  if (!p || !p.avatar_document_id) return;
  homeOpenAvatarCropper(personId, p.avatar_document_id, { offsetX: p.avatar_offset_x || 50, offsetY: p.avatar_offset_y || 50, scale: p.avatar_scale || 100 });
}
function homeInitPhotoInput() {
  const input = document.getElementById('htPhotoInput');
  if (!input || input.dataset.bound) return;
  input.dataset.bound = '1';
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file || !htPhotoTargetId) return;
    const form = new FormData();
    form.append('file', file);
    form.append('personId', htPhotoTargetId);
    try {
      const res = await fetch('/api/trees/' + homeTree.treeId + '/documents', { method: 'POST', credentials: 'include', body: form });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const { document: doc } = await res.json();
      homeOpenAvatarCropper(htPhotoTargetId, doc.id, { offsetX: 50, offsetY: 50, scale: 100 });
    } catch (e) {
      homeShowToast(t('ht-x-error') + e.message);
    }
  });
}

function homeOpenAvatarCropper(personId, documentId, initial) {
  homeCloseAllOverlays();
  let offsetX = initial.offsetX, offsetY = initial.offsetY, scale = initial.scale;
  const fileUrl = '/api/trees/' + homeTree.treeId + '/documents/' + documentId + '/file';
  const backdrop = document.createElement('div');
  backdrop.className = 'hti-backdrop';
  backdrop.innerHTML =
    '<div class="hti-card" style="width:min(380px,100%)">' +
      '<button type="button" class="hti-close" data-close>✕</button>' +
      '<h3>' + escapeHtml(t('ht-crop-title')) + '</h3>' +
      '<div class="hti-err" data-err hidden></div>' +
      '<div class="hti-crop-box" data-box style="background-image:url(' + fileUrl + ');background-size:' + scale + '%;background-position:' + offsetX + '% ' + offsetY + '%"></div>' +
      '<div class="hti-crop-controls">' +
        '<button type="button" class="hti-tool" data-zoom="-10">−</button>' +
        '<span data-zoom-val>' + scale + '%</span>' +
        '<button type="button" class="hti-tool" data-zoom="10">+</button>' +
      '</div>' +
      '<p class="hti-crop-hint">' + escapeHtml(t('ht-crop-hint')) + '</p>' +
      '<div class="hti-actions-row">' +
        '<button type="button" class="hti-btn-secondary" data-close>' + escapeHtml(t('ht-b-cancel')) + '</button>' +
        '<button type="button" class="hti-btn-primary" data-save>' + escapeHtml(t('ht-b-save')) + '</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(backdrop);
  const box = backdrop.querySelector('[data-box]');
  const zoomVal = backdrop.querySelector('[data-zoom-val]');
  function applyBoxStyle() {
    box.style.backgroundSize = scale + '%';
    box.style.backgroundPosition = offsetX + '% ' + offsetY + '%';
    zoomVal.textContent = scale + '%';
  }
  let dragState = null;
  box.addEventListener('mousedown', e => {
    dragState = { startX: e.clientX, startY: e.clientY, startOX: offsetX, startOY: offsetY };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
  function onMove(e) {
    if (!dragState) return;
    const rect = box.getBoundingClientRect();
    const dx = (e.clientX - dragState.startX) / rect.width * 100;
    const dy = (e.clientY - dragState.startY) / rect.height * 100;
    // Тянем фото за курсором: сдвигаем окно просмотра в обратную сторону.
    offsetX = Math.max(0, Math.min(100, dragState.startOX - dx));
    offsetY = Math.max(0, Math.min(100, dragState.startOY - dy));
    applyBoxStyle();
  }
  function onUp() {
    dragState = null;
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  }
  backdrop.querySelectorAll('[data-zoom]').forEach(btn => {
    btn.addEventListener('click', () => {
      scale = Math.max(100, Math.min(300, scale + parseInt(btn.getAttribute('data-zoom'), 10)));
      applyBoxStyle();
    });
  });
  const close = () => { backdrop.remove(); window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
  backdrop.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  const saveBtn = backdrop.querySelector('[data-save]');
  const errBox = backdrop.querySelector('[data-err]');
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true; saveBtn.textContent = t('ht-b-saving');
    try {
      const res = await fetch('/api/trees/' + homeTree.treeId + '/people/' + personId + '/avatar', {
        method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId, offsetX, offsetY, scale })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      close();
      await loadHomeTree();
      homeShowToast(t('ht-hint-photo'), 'success');
    } catch (e) {
      errBox.textContent = t('ht-x-error') + e.message;
      errBox.hidden = false;
      saveBtn.disabled = false; saveBtn.textContent = t('ht-b-save');
    }
  });
}

// Тот же порядок (поколение → кластеры супругов), что уже используется при отрисовке
// самого дерева в renderHomeTree() — переиспользуем расчёт, а не изобретаем новый.
function homeGetPeopleInKinshipOrder() {
  const { people, relationships } = homeTree;
  const gen = computeHomeGenerations(people, relationships);
  const spouseMap = homeSpouseMap();
  const byGen = new Map();
  people.forEach(p => {
    const g = gen.get(p.id) || 0;
    if (!byGen.has(g)) byGen.set(g, []);
    byGen.get(g).push(p);
  });
  const levels = [...byGen.entries()].sort((a, b) => a[0] - b[0]);
  const ordered = [];
  levels.forEach(([, list]) => {
    homeBuildClusters(list, spouseMap).forEach(cluster => cluster.forEach(p => ordered.push(p)));
  });
  return ordered;
}

function homeRenderPersonsPage(sortMode) {
  const listEl = document.getElementById('hpList');
  if (!listEl) return;
  const items = sortMode === 'alpha'
    ? [...homeTree.people].sort((a, b) => (homePersonName(a) || '').localeCompare(homePersonName(b) || '', 'ru'))
    : homeGetPeopleInKinshipOrder();
  listEl.innerHTML = items.map(p => {
    const name = escapeHtml(homePersonName(p) || t('ht-noname'));
    const years = escapeHtml([p.birth_date, p.death_date].filter(Boolean).join(' – '));
    return '<button type="button" class="hti-persons-item" data-person="' + escapeHtml(p.id) + '">' +
             '<span class="hti-persons-item-name">' + name + '</span>' +
             (years ? '<span class="hti-persons-item-years">' + years + '</span>' : '') +
           '</button>';
  }).join('') || '<p class="hti-persons-empty">' + escapeHtml(t('ht-empty')) + '</p>';

  listEl.querySelectorAll('.hti-persons-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-person');
      homeTree.focusId = id;
      location.hash = '';
      renderHomeTree();
      requestAnimationFrame(() => {
        const el = document.querySelector('.ht-person[data-person="' + CSS.escape(id) + '"]');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      });
    });
  });
}

let hpSortMode = 'kinship';
// Переключает между страницей дерева и страницей «Список персон» по хэшу в адресе —
// у страницы списка настоящий URL (gamlb.org/#persons): работает «назад» в браузере,
// ссылку можно сохранить/переслать, обновление страницы остаётся на месте.
function homeApplyRoute() {
  const personsPage = document.getElementById('homePersonsPage');
  const bodyEl = document.getElementById('homeTreeBody');
  if (!personsPage || !bodyEl) return;
  const isPersons = location.hash === '#persons';
  personsPage.hidden = !isPersons;
  bodyEl.style.display = isPersons ? 'none' : '';
  if (isPersons) homeRenderPersonsPage(hpSortMode);
}
function homeInitPersonsPage() {
  const backLink = document.getElementById('hpBackLink');
  if (backLink) backLink.addEventListener('click', e => { e.preventDefault(); location.hash = ''; });
  document.querySelectorAll('#homePersonsPage .hti-persons-sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      hpSortMode = btn.getAttribute('data-sort');
      document.querySelectorAll('#homePersonsPage .hti-persons-sort-btn').forEach(b => b.classList.toggle('active', b === btn));
      homeRenderPersonsPage(hpSortMode);
    });
  });
  window.addEventListener('hashchange', homeApplyRoute);
}

function homeOpenCheatSheet() {
  homeCloseAllOverlays();
  const cols = [
    [t('ht-cheatsheet-global'), [['Ctrl/⌘ + / −', t('ht-hk-zoom')], ['Ctrl/⌘ + 0', t('ht-hk-zoom-reset')], ['Esc', t('ht-hk-esc')]]],
    [t('ht-cheatsheet-nav'), [['↑ ↓ ← →', t('ht-hk-arrows')], ['Space', t('ht-hk-space')], ['Home', t('ht-hk-home')]]],
    [t('ht-cheatsheet-edit'), [['E / F2 / Enter', t('ht-hk-e')], ['Delete', t('ht-hk-delete')], ['Ctrl/⌘ + D', t('ht-hk-ctrld')]]],
    [t('ht-cheatsheet-add'), [['P S C B', t('ht-hk-psbc')]]],
  ];
  const backdrop = document.createElement('div');
  backdrop.className = 'hti-backdrop';
  backdrop.innerHTML =
    '<div class="hti-card" style="width:min(600px,100%)">' +
      '<button type="button" class="hti-close" data-close>✕</button>' +
      '<h3>⌨ ' + escapeHtml(t('ht-cheatsheet-title')) + '</h3>' +
      '<div class="hti-cheatsheet-grid">' +
        cols.map(([title, rows]) =>
          '<div class="hti-cheatsheet-col"><h5>' + escapeHtml(title) + '</h5>' +
            rows.map(([combo, desc]) => '<div class="hti-cheatsheet-row"><span>' + escapeHtml(desc) + '</span><kbd>' + escapeHtml(combo) + '</kbd></div>').join('') +
          '</div>'
        ).join('') +
      '</div>' +
    '</div>';
  document.body.appendChild(backdrop);
  backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) backdrop.remove(); });
  backdrop.querySelector('[data-close]').addEventListener('click', () => backdrop.remove());
}

async function homeUnlinkRelation(relId) {
  if (!window.confirm(t('ht-c-relationship'))) return;
  const res = await fetch('/api/trees/' + homeTree.treeId + '/relationships/' + relId, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) { homeShowToast(t('ht-x-error') + 'HTTP ' + res.status); return; }
  await loadHomeTree();
  homeShowToast(t('ht-hint-unlinked'), 'success');
}

function renderCreateTreeForm() {
  const body = document.getElementById('homeTreeBody');
  body.innerHTML =
    '<div class="ht-create">' +
      '<p>' + escapeHtml(t('ht-notree')) + '</p>' +
      '<input id="htNewName" type="text" placeholder="' + escapeHtml(t('ht-name-ph')) + '" maxlength="120">' +
      '<button type="button" id="htCreateBtn">' + escapeHtml(t('ht-create-btn')) + '</button>' +
      '<div class="ht-err" id="htCreateErr" hidden></div>' +
    '</div>';

  const btn   = document.getElementById('htCreateBtn');
  const input = document.getElementById('htNewName');
  const err   = document.getElementById('htCreateErr');

  async function create() {
    const name = input.value.trim();
    err.hidden = true;
    if (!name) { err.textContent = t('ht-name-required'); err.hidden = false; return; }
    btn.disabled = true;
    btn.textContent = t('ht-creating');
    try {
      const res = await fetch('/api/trees', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (!res.ok) throw new Error('CREATE_FAILED');
      await loadHomeTree();
    } catch (e) {
      err.textContent = t('ht-create-error');
      err.hidden = false;
      btn.disabled = false;
      btn.textContent = t('ht-create-btn');
    }
  }

  btn.addEventListener('click', create);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
}

async function loadHomeTree() {
  const section = document.getElementById('homeTree');
  if (!section) return;
  section.hidden = false;
  initHomeTreeControls();

  const body = document.getElementById('homeTreeBody');

  try {
    const treesRes = await fetch('/api/trees', { credentials: 'include' });
    if (!treesRes.ok) throw new Error('TREES_FAILED');
    const { trees } = await treesRes.json();

    if (!trees || !trees.length) {
      const countEl = document.getElementById('homeTreeCount');
      if (countEl) countEl.textContent = '0';
      renderCreateTreeForm();
      return;
    }

    const tree = trees.find(tr => tr.role === 'owner') || trees[0];
    homeTree.treeId = tree.id;
    homeTree.readOnly = tree.role !== 'owner';

    const [peopleRes, relRes, dnaRes] = await Promise.all([
      fetch('/api/trees/' + tree.id + '/people', { credentials: 'include' }),
      fetch('/api/trees/' + tree.id + '/relationships', { credentials: 'include' }),
      // Наборы ДНК нужны только ради значка; ошибка здесь не должна ломать древо.
      fetch('/api/trees/' + tree.id + '/dna/profiles', { credentials: 'include' }).catch(() => null)
    ]);
    if (!peopleRes.ok || !relRes.ok) throw new Error('DATA_FAILED');

    const { people } = await peopleRes.json();
    const { relationships } = await relRes.json();
    homeTree.people = people || [];
    homeTree.relationships = relationships || [];
    homeTree.rootPersonId = tree.root_person_id || null;
    homeTree.dnaPersonIds = [];
    if (dnaRes && dnaRes.ok) {
      try {
        const { profiles } = await dnaRes.json();
        homeTree.dnaPersonIds = (profiles || []).map(pr => pr.person_id).filter(Boolean);
      } catch (err) { /* значок просто не появится */ }
    }
    renderHomeTree();
    homeApplyRoute();
  } catch (e) {
    body.innerHTML = '<p class="home-tree-msg">' + escapeHtml(t('ht-error')) + '</p>';
  }
}

// Печать древа. Отдельного PDF-движка не нужно: печать браузера умеет
// сохранять в PDF, а печатные стили оставляют на листе только само древо.
(function initTreePrint() {
  const btn = document.getElementById('htPrint');
  if (!btn) return;
  btn.addEventListener('click', () => {
    document.body.classList.add('printing-tree');
    // Снимаем класс после закрытия окна печати, иначе страница останется урезанной.
    const cleanup = () => { document.body.classList.remove('printing-tree'); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => { window.print(); }, 60);
  });
})();

// Верхнее меню строится из общего файла menu.js — того же, что читает кабинет.
// Раздел раскрывается кликом в полосу под меню.
// Разделы и выпадающие меню строит header.js — общий компонент шапки.

// Восстанавливаем сессию при загрузке страницы.
// Если сессии нет — открываем полноэкранный шлюз входа (стартовая страница).
// Адреса /login и /register отдельных страниц не имеют: сервер отдаёт на них
// ту же главную, а форма показывается поверх неё. Вошедшему человеку показывать
// её незачем — он уходит в кабинет.
function isAuthEntryPath() {
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '/login' || path === '/register';
}

fetch('/api/auth/me', { credentials: 'include' })
  .then(r => r.ok ? r.json() : null)
  .then(body => {
    if (body?.user) {
      if (isAuthEntryPath()) { window.location.replace('/app'); return; }
      // Стартовая страница вошедшего — новый экран древа (решение владельца
      // 20.09.2026). Старый виджет на этой странице остаётся, но вошедший
      // его не видит: сразу уходит на /tree/. Петли нет: /tree/ с
      // недействительной сессией возвращает сюда, а здесь сессия не пройдёт
      // и покажется форма входа.
      window.location.replace('/tree/');
      return;
    } else {
      const modal = document.getElementById('modal');
      modal.classList.add('gate-mode', 'active');
      switchTab(window.location.pathname.replace(/\/+$/, '') === '/register' ? 'register' : 'login');
      setTimeout(() => renderGoogleButton('googleBtnContainer'), 80);
    }
  })
  .catch(() => {
    // Бэкенд недоступен — не блокируем сайт наглухо без возможности объяснить проблему,
    // но и не открываем контент как будто всё в порядке: показываем тот же шлюз,
    // agLogin/agRegister сами сообщат "Verbindungsfehler" при попытке входа.
    const modal = document.getElementById('modal');
    modal.classList.add('gate-mode', 'active');
    switchTab('login');
  });

// Google SDK — рендерим кнопку когда SDK готов
window.addEventListener('load', () => {
  if (typeof google !== 'undefined') renderGoogleButton('googleBtnContainer');
});
document.querySelector('script[src*="accounts.google.com"]')
  ?.addEventListener('load', () => renderGoogleButton('googleBtnContainer'));

// Куда вести человека после входа. Если в его древах есть хотя бы один
// человек, открываем главную с древом — он продолжает работу с того места,
// где остановился. Если древо пустое или его нет, ведём в кабинет: там есть
// обзор и кнопка добавления, а пустое древо на главной выглядит как пустая
// страница с одной кнопкой.
// Вход уводит со страницы сразу: главную перед уходом не перерисовываем и не
// грузим — ни виджет древа, ни сообщения (замечание владельца 03.10, №4:
// после пароля всё зависало, потом белый экран). Окно входа остаётся тёмным
// до перехода; новая страница сама поднимет сессию и шапку.
async function goAfterLogin() {
  try {
    const response = await fetch('/api/trees', { credentials: 'include' });
    if (response.ok) {
      const body = await response.json();
      const trees = (body && body.trees) || [];
      // Есть ли в дереве люди — достаточно одного человека и общего числа
      // (people-list?count=1). Раньше здесь грузился весь список, около
      // 2800 человек, и после ввода пароля страница висела (№4, 03.10).
      for (const tree of trees) {
        const people = await fetch('/api/trees/' + encodeURIComponent(tree.id) + '/people-list?count=1',
          { credentials: 'include' });
        if (!people.ok) continue;
        const list = await people.json();
        if (list && Number(list.total) > 0) {
          // Древо с людьми открывается на новом экране (решение владельца 20.09.2026).
          window.location.href = '/tree/';
          return;
        }
      }
    }
  } catch (error) {
    // Сеть подвела — ведём в кабинет: он работает в любом случае.
  }
  window.location.href = '/app';
}

async function logoutUser() {
  // Сторож выключается до запроса: иначе он может сработать сам во время
  // ожидания ответа и увести страницу вторым редиректом.
  if (window.gamlbSessionGuard) window.gamlbSessionGuard.stop();
  // Ответа сервера обязательно дожидаемся: он стирает куку сессии. Прежде
  // запрос отправлялся без ожидания, и если человек сразу входил под другим
  // аккаунтом, очистка приходила уже после нового входа и рвала его сессию —
  // либо старая кука ещё действовала, и открывался чужой кабинет.
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch (error) {
    // Сеть недоступна — всё равно уводим человека со страницы: держать
    // на экране чужие данные хуже, чем не достучаться до сервера.
  }

  if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
    google.accounts.id.disableAutoSelect();
  }

  // Полная перезагрузка вместо переключения панелей: в памяти страницы
  // остаются имя, древа и настройки прежнего пользователя, и без
  // перезагрузки следующий вход показывал бы чужие данные.
  window.location.replace('/');
}

document.getElementById('modal').addEventListener('click', function(e) {
  if(e.target === this) closeModal();
});

document.addEventListener('keydown', function(e) {
  if(e.key === 'Escape') closeModal();
});
