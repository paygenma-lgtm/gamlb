// Тексты раздела «История вероисповеданий» на русском, немецком и английском.
//
// Структура у трёх языков одна и та же: три вкладки, в каждой вводная строка и
// блоки (заголовок, абзацы, пункты). Совпадение формы проверяет тест
// apps/web/tests/faith-history.test.mjs.
//
// В тексты вошли только утверждения, сверенные со справочниками 09.11.2026
// (docs/state/claude-2-1-459e1d.md). Названия сёл, детали католических поселений,
// названия архивов и архивных фондов в раздел не включены по слову владельца.
//
// block = { title, paragraphs?: string[], items?: [{ label?, text }], ordered?: boolean }

export const FAITH_TEXTS = {
  ru: {
    eyebrow: 'Главное',
    title: 'История вероисповеданий',
    tablistLabel: 'Вероисповедания',
    literatureTitle: 'Список литературы',
    literature: [
      'Global Anabaptist Mennonite Encyclopedia Online (GAMEO).',
      'Mennonitisches Lexikon (MennLex).'
    ],
    tabs: [
      {
        id: 'germans',
        label: 'Католики, лютеране, меннониты и баптисты',
        intro: 'Немцы в России были разной веры: от неё зависело, в какой церковной книге записан ваш предок, на каком языке велась запись и в каком архиве её искать.',
        blocks: [
          {
            title: 'Как они оказались в России',
            paragraphs: [
              '22 июля 1763 года Екатерина II подписала манифест, приглашавший иностранцев селиться в стране. Колонистам обещали свободу вероисповедания, землю, освобождение от налогов на первые годы и от воинской повинности. Так появились немецкие колонии на Волге (с 1764 года) и позднее в Причерноморье (с 1804 года).'
            ]
          },
          {
            title: 'Лютеране',
            items: [
              { label: 'Откуда', text: 'Реформация. Выступление Мартина Лютера (1517) и Аугсбургское исповедание (1530).' },
              { label: 'Особенности', text: 'богослужение на родном языке, Библия и катехизис Лютера, пастор и церковный совет в общине, школа при церкви.' },
              { label: 'В России', text: 'самая многочисленная немецкая конфессия. Церковь управлялась Генеральной консисторией в Санкт-Петербурге.' },
              { label: 'Для родословной', text: 'приходские книги рождений, браков и смертей, исповедные списки, списки конфирмации.' }
            ]
          },
          {
            title: 'Католики',
            items: [
              { label: 'Откуда', text: 'Римско-католическая церковь, подчинённая папе римскому.' },
              { label: 'В России', text: 'католиками были поляки, литовцы и часть немецких колонистов.' },
              { label: 'Для родословной', text: 'метрические книги католических приходов; имена святых-покровителей помогают сверить даты.' }
            ]
          },
          {
            title: 'Меннониты',
            items: [
              { label: 'Откуда', text: 'анабаптистское движение XVI века, названное по имени Менно Симонса (1496–1561) из Фрисландии. Меннониты не признавали крещение младенцев, крестили сознательных взрослых, отказывались от присяги и оружия.' },
              { label: 'Путь', text: 'Нидерланды, затем долина Вислы в Пруссии, затем Россия. Первые крупные поселения — Хортица (1789) и Молочная (1804) на юге нынешней Украины.' },
              { label: 'Привилегии', text: 'освобождение от воинской повинности, самоуправление общин. В 1870-х годах их отменили, и значительная часть меннонитов уехала в Северную Америку.' },
              { label: 'Внутреннее деление', text: 'в 1860 году в Молочной возникла Братская меннонитская церковь. Это движение пробуждения, близкое к баптистам.' },
              { label: 'Для родословной', text: 'важные справочники — Global Anabaptist Mennonite Encyclopedia Online (GAMEO) и Mennonitisches Lexikon (MennLex).' }
            ]
          },
          {
            title: 'Баптисты',
            items: [
              { label: 'Откуда', text: 'движение начала XVII века (английские общины в Амстердаме, Джон Смит) с основным принципом крещения взрослых по вере.' },
              { label: 'В России', text: 'с 1860-х годов, одновременно в нескольких местах: на Кавказе (Тифлис, крещение Никиты Воронина в 1867 году) и на юге Украины. Немецкие баптисты пришли с запада, из Пруссии и Польши.' },
              { label: 'В СССР', text: 'в 1944 году создан Всесоюзный совет евангельских христиан-баптистов. Часть общин отказалась регистрироваться и действовала подпольно.' },
              { label: 'Для родословной', text: 'общинные списки членов и записи о крещении ведутся иначе, чем метрические книги; ищите их в архивах общин и в семейных документах.' }
            ]
          },
          {
            title: 'Общая судьба в XX веке',
            paragraphs: [
              'После 1917 года церковь была отделена от государства. Церковные записи рождений, браков и смертей передали органам ЗАГС. В 1941–1942 годах немцев депортировали в Сибирь, Казахстан и Среднюю Азию, общины были закрыты. Поэтому семейные источники часто начинаются с церковных книг до 1918 года, а продолжаются документами ЗАГС и комендатур.'
            ]
          },
          {
            title: 'Это интересно',
            items: [
              { label: 'Пастор — летописец', text: 'он мог быть единственным грамотным человеком в селе, вёл книги, учил детей и писал прошения.' },
              { label: 'Язык записи', text: 'одна семья в разных документах пишется по-немецки, по-русски и по-латыни: сверяйте разные написания.' }
            ]
          }
        ]
      },
      {
        id: 'orthodoxy',
        label: 'Православие в России',
        intro: 'Православие — вера, с которой у многих русских, украинских и белорусских семей связаны метрические книги и первые документы о предках.',
        blocks: [
          {
            title: 'Ключевые вехи',
            items: [
              { label: '988 год', text: 'крещение Руси при князе Владимире. Церковь подчинялась Константинопольскому патриарху.' },
              { label: 'XV век', text: 'падение Константинополя (1453) и фактическая самостоятельность московской церкви.' },
              { label: '1589 год', text: 'учреждено патриаршество в Москве, первый патриарх — Иов.' },
              { label: '1650–1660-е годы', text: 'реформа патриарха Никона. Церковный собор 1666–1667 годов осудил противников реформы. Возник раскол, и старообрядцы стали отдельной общиной.' },
              { label: '1721 год', text: 'Пётр I упразднил патриаршество и учредил Святейший Синод. Церковь стала частью государственного управления.' },
              { label: '1917–1918 годы', text: 'восстановлено патриаршество (патриарх Тихон). Декрет 1918 года отделил церковь от государства.' },
              { label: '1920–1930-е годы', text: 'массовые закрытия храмов и репрессии духовенства.' },
              { label: '1943 год', text: 'частичное восстановление церковной жизни.' },
              { label: '1988 год', text: 'празднование тысячелетия Крещения Руси.' }
            ]
          },
          {
            title: 'Что это значит для родословной',
            items: [
              { label: 'Метрические книги', text: 'Синод требовал вести записи о крещении, браке и смерти с 1722 года. С 1802 года книги вели в двух экземплярах, а с 1837 года по единой форме из трёх частей (родившиеся, бракосочетавшиеся, умершие). Один экземпляр хранили в приходе, другой отправляли в консисторию.' },
              { label: 'Исповедные ведомости', text: 'ежегодные списки прихожан, где видны семья, возраст и место жительства.' },
              { label: 'Ревизские сказки', text: 'налоговая перепись податного населения (1719–1858): состав семьи, возраст и помещик.' },
              { label: 'Старообрядцы', text: 'их записи часто ведутся отдельно, иногда без государственной регистрации.' },
              { label: 'После 1918 года', text: 'записи ведут органы ЗАГС.' }
            ]
          },
          {
            title: 'Это интересно',
            items: [
              { label: 'Дата в книгах', text: 'до февраля 1918 года в России действовал юлианский календарь. Даты в книгах отстают от нынешних на 12–13 дней.' },
              { label: 'Имя по святцам', text: 'ребёнка называли по святому в день рождения или крещения. Это помогает проверить дату.' },
              { label: 'Духовное сословие', text: 'записи о священниках и дьяконах часто содержат данные об их семье: духовное сословие хорошо документировано.' }
            ]
          }
        ]
      },
      {
        id: 'greeks',
        label: 'Греки в России',
        intro: 'Греки пришли в Россию в разное время и разными путями. Объединяет их православная вера и греческий язык богослужения, но говорили они на разных диалектах.',
        blocks: [
          {
            title: 'Три больших потока',
            ordered: true,
            items: [
              { label: 'Нежинские греки', text: 'с XVII века греческие купцы жили в Нежине (Черниговщина) и получили торговые привилегии.' },
              { label: 'Приазовские греки', text: 'в 1778 году, по распоряжению Екатерины II, христиан вывели из Крыма и поселили в районе нынешнего Мариуполя (всего около 31 тыс. человек, из них около 18 тыс. греков). Среди них были две группы: греки-румеи (говорили на греческом диалекте) и уруми (тюркоязычные, но православные). Основан город Мариуполь.' },
              { label: 'Понтийские греки', text: 'выходцы с побережья Чёрного моря и из Малой Азии, поселившиеся на Кавказе и в Закавказье.' }
            ]
          },
          {
            title: 'Одесса и «Филики Этерия»',
            paragraphs: [
              'Одесса была важным греческим центром. В 1814 году здесь основали тайное общество «Филики Этерия», готовившее освободительное движение в Греции. Греческие купцы строили в городе храмы и школы.'
            ]
          },
          {
            title: 'В XX веке',
            items: [
              { text: 'С конца 1937 года греков затронула «греческая операция» НКВД.' },
              { text: 'В июне 1944 года крымских греков депортировали в Среднюю Азию.' },
              { text: 'В июне 1949 года депортация коснулась понтийских греков на Кавказе.' }
            ]
          },
          {
            title: 'Что это значит для родословной',
            items: [
              { text: 'Православные записи греков ведутся в православных метрических книгах (см. вкладку «Православие в России»), иногда с греческими именами и отчествами.' },
              { text: 'Фамилии часто оканчиваются на -ов (русифицированные) или сохраняют греческие окончания (-идис, -оглу, -ополо).' }
            ]
          },
          {
            title: 'Это интересно',
            items: [
              { text: 'Греки-уруми говорили по-тюркски, но были православными. Это пример того, что язык и вера не всегда совпадают.' }
            ]
          }
        ]
      }
    ]
  },

  de: {
    eyebrow: 'Hauptseite',
    title: 'Glaubensgeschichte',
    tablistLabel: 'Konfessionen',
    literatureTitle: 'Literatur',
    literature: [
      'Global Anabaptist Mennonite Encyclopedia Online (GAMEO).',
      'Mennonitisches Lexikon (MennLex).'
    ],
    tabs: [
      {
        id: 'germans',
        label: 'Katholiken, Lutheraner, Mennoniten und Baptisten',
        intro: 'Deutsche in Russland gehörten verschiedenen Konfessionen an. Sie bestimmte, in welchem Kirchenbuch ein Vorfahr steht, in welcher Sprache der Eintrag verfasst wurde und in welchem Archiv man suchen muss.',
        blocks: [
          {
            title: 'Wie sie nach Russland kamen',
            paragraphs: [
              'Am 22. Juli 1763 unterzeichnete Katharina II. ein Manifest, das Ausländer zur Ansiedlung einlud. Zugesagt wurden Religionsfreiheit, Land, Steuerfreiheit für die ersten Jahre und Befreiung vom Militärdienst. So entstanden deutsche Kolonien an der Wolga (ab 1764) und später am Schwarzen Meer (ab 1804).'
            ]
          },
          {
            title: 'Lutheraner',
            items: [
              { label: 'Herkunft', text: 'Reformation, Martin Luther (1517), Augsburger Bekenntnis (1530).' },
              { label: 'Besonderheiten', text: 'Gottesdienst in der Muttersprache, Bibel und Katechismus, Pastor und Kirchenrat, Schule bei der Kirche.' },
              { label: 'In Russland', text: 'die zahlenmäßig größte deutsche Konfession. Die Kirche wurde vom Generalkonsistorium in Sankt Petersburg geleitet.' },
              { label: 'Für die Ahnenforschung', text: 'Kirchenbücher für Taufen, Heiraten und Sterbefälle, Beichtlisten, Konfirmationslisten.' }
            ]
          },
          {
            title: 'Katholiken',
            items: [
              { label: 'Herkunft', text: 'Römisch-katholische Kirche unter dem Papst.' },
              { label: 'In Russland', text: 'Katholiken waren Polen, Litauer und ein Teil der deutschen Kolonisten.' },
              { label: 'Für die Ahnenforschung', text: 'Matrikelbücher der katholischen Pfarreien; Namenspatrone helfen, Daten zu prüfen.' }
            ]
          },
          {
            title: 'Mennoniten',
            items: [
              { label: 'Herkunft', text: 'täuferische Bewegung des 16. Jahrhunderts, benannt nach Menno Simons (1496–1561) aus Friesland. Sie lehnten die Kindertaufe ab, tauften bewusst Erwachsene und verweigerten Eid und Waffendienst.' },
              { label: 'Weg', text: 'Niederlande, dann Weichselgebiet in Preußen, dann Russland. Erste große Siedlungen: Chortitza (1789) und Molotschna (1804) im Süden der heutigen Ukraine.' },
              { label: 'Privilegien', text: 'Befreiung vom Militärdienst, Selbstverwaltung. In den 1870er Jahren wurden sie aufgehoben, und ein großer Teil wanderte nach Nordamerika aus.' },
              { label: 'Innere Entwicklung', text: '1860 entstand in Molotschna die Mennonitische Brüdergemeinde, eine Erweckungsbewegung nahe den Baptisten.' },
              { label: 'Für die Ahnenforschung', text: 'wichtige Nachschlagewerke sind die Global Anabaptist Mennonite Encyclopedia Online (GAMEO) und das Mennonitische Lexikon (MennLex).' }
            ]
          },
          {
            title: 'Baptisten',
            items: [
              { label: 'Herkunft', text: 'Bewegung des frühen 17. Jahrhunderts (englische Gemeinden in Amsterdam, John Smyth) mit der Taufe Erwachsener auf Glaubensbekenntnis.' },
              { label: 'In Russland', text: 'ab den 1860er Jahren an mehreren Orten zugleich: im Kaukasus (Tiflis, Taufe von Nikita Woronin 1867) und im Süden der Ukraine. Deutsche Baptisten kamen aus Preußen und Polen.' },
              { label: 'In der Sowjetunion', text: '1944 wurde der Allunionsrat der Evangeliumschristen-Baptisten gegründet. Ein Teil der Gemeinden lehnte die Registrierung ab und arbeitete im Untergrund.' },
              { label: 'Für die Ahnenforschung', text: 'Mitgliederlisten und Taufeinträge der Gemeinden sind anders geführt als Kirchenbücher; sie liegen in Gemeindearchiven und Familienpapieren.' }
            ]
          },
          {
            title: 'Das 20. Jahrhundert',
            paragraphs: [
              'Nach 1917 wurden Kirche und Staat getrennt, die Personenstandsregister gingen an die Standesämter (ZAGS). 1941–1942 wurden Deutsche nach Sibirien, Kasachstan und Zentralasien deportiert, Gemeinden wurden aufgelöst. Familienquellen beginnen daher oft mit Kirchenbüchern bis 1918 und setzen sich mit Standesamts- und Kommandanturakten fort.'
            ]
          },
          {
            title: 'Wussten Sie?',
            items: [
              { label: 'Der Pastor als Chronist', text: 'Er konnte der einzige Schriftkundige im Dorf sein, führte die Bücher, unterrichtete und schrieb Gesuche.' },
              { label: 'Sprache der Einträge', text: 'Dieselbe Familie erscheint in Deutsch, Russisch und Latein: Schreibweisen vergleichen.' }
            ]
          }
        ]
      },
      {
        id: 'orthodoxy',
        label: 'Orthodoxie in Russland',
        intro: 'Die Orthodoxie ist der Glaube, mit dem bei vielen russischen, ukrainischen und belarussischen Familien die Kirchenbücher und ersten Dokumente der Vorfahren verbunden sind.',
        blocks: [
          {
            title: 'Wichtige Stationen',
            items: [
              { label: '988', text: 'Taufe der Rus unter Fürst Wladimir. Die Kirche unterstand dem Patriarchen von Konstantinopel.' },
              { label: '15. Jahrhundert', text: 'Fall Konstantinopels (1453) und faktische Eigenständigkeit der Moskauer Kirche.' },
              { label: '1589', text: 'Einführung des Patriarchats in Moskau, erster Patriarch war Hiob.' },
              { label: '1650er–1660er', text: 'Reformen des Patriarchen Nikon. Das Konzil von 1666–1667 verurteilte die Gegner. Es kam zur Kirchenspaltung, die Altgläubigen wurden eine eigene Gemeinschaft.' },
              { label: '1721', text: 'Peter I. schaffte das Patriarchat ab und gründete den Heiligen Synod. Die Kirche wurde Teil der Staatsverwaltung.' },
              { label: '1917–1918', text: 'Das Patriarchat wurde wiederhergestellt (Patriarch Tichon). Das Dekret von 1918 trennte Kirche und Staat.' },
              { label: '1920er–1930er', text: 'Massenhafte Schließung von Kirchen und Verfolgung der Geistlichen.' },
              { label: '1943', text: 'Teilweise Wiederherstellung des kirchlichen Lebens.' },
              { label: '1988', text: 'Feier des tausendjährigen Jubiläums der Taufe der Rus.' }
            ]
          },
          {
            title: 'Bedeutung für die Ahnenforschung',
            items: [
              { label: 'Kirchenbücher (Metrika)', text: 'Der Synod verlangte ab 1722 Einträge zu Taufe, Heirat und Tod. Ab 1802 wurden die Bücher doppelt geführt, ab 1837 in einheitlicher Form mit drei Teilen (Geborene, Getraute, Verstorbene). Ein Exemplar blieb in der Gemeinde, das andere ging an das Konsistorium.' },
              { label: 'Beichtlisten', text: 'Jährliche Gemeindelisten mit Familie, Alter und Wohnort.' },
              { label: 'Revisionslisten', text: 'Steuerzählung der steuerpflichtigen Bevölkerung (1719–1858): Familienbestand, Alter, Gutsherr.' },
              { label: 'Altgläubige', text: 'Ihre Aufzeichnungen wurden oft getrennt geführt, manchmal ohne staatliche Registrierung.' },
              { label: 'Nach 1918', text: 'Einträge führen die Standesämter (ZAGS).' }
            ]
          },
          {
            title: 'Wussten Sie?',
            items: [
              { label: 'Datum in den Büchern', text: 'Bis Februar 1918 galt in Russland der Julianische Kalender. Die Daten weichen um 12–13 Tage von den heutigen ab.' },
              { label: 'Name nach dem Heiligenkalender', text: 'Das Kind erhielt den Namen des Heiligen vom Geburts- oder Tauftag. Das hilft, Daten zu prüfen.' },
              { label: 'Geistlichenstand', text: 'Einträge zu Priestern und Diakonen enthalten oft Angaben zur Familie: Der geistliche Stand ist gut dokumentiert.' }
            ]
          }
        ]
      },
      {
        id: 'greeks',
        label: 'Griechen in Russland',
        intro: 'Griechen kamen zu unterschiedlichen Zeiten und auf verschiedenen Wegen nach Russland. Verbunden sind sie durch den orthodoxen Glauben und die griechische Liturgiesprache, sprachen aber unterschiedliche Dialekte.',
        blocks: [
          {
            title: 'Drei große Ströme',
            ordered: true,
            items: [
              { label: 'Neschiner Griechen', text: 'Seit dem 17. Jahrhundert lebten griechische Kaufleute in Neschin (Gebiet Tschernihiw) mit Handelsprivilegien.' },
              { label: 'Asow-Griechen', text: '1778 wurden auf Anordnung Katharinas II. Christen aus der Krim ins Asowsche Gebiet umgesiedelt, in die Gegend des heutigen Mariupol (insgesamt etwa 31 000 Menschen, davon rund 18 000 Griechen). Es gab zwei Gruppen: Rumäer (Rumei, sprachen einen griechischen Dialekt) und Urum (turksprachig, aber orthodox). Gegründet wurde die Stadt Mariupol.' },
              { label: 'Pontosgriechen', text: 'Zugewanderte von der Schwarzmeerküste und aus Kleinasien, die sich im Kaukasus und in Transkaukasien niederließen.' }
            ]
          },
          {
            title: 'Odessa und die „Filiki Eteria“',
            paragraphs: [
              'Odessa war ein wichtiges griechisches Zentrum. 1814 wurde hier die Geheimgesellschaft „Filiki Eteria“ gegründet, die die Befreiung Griechenlands vorbereitete. Griechische Kaufleute bauten Kirchen und Schulen.'
            ]
          },
          {
            title: 'Im 20. Jahrhundert',
            items: [
              { text: 'Ab Ende 1937 betraf die „griechische Operation“ des NKWD viele Griechen.' },
              { text: 'Im Juni 1944 wurden die Krimgriechen nach Zentralasien deportiert.' },
              { text: 'Im Juni 1949 betraf die Deportation Pontosgriechen im Kaukasus.' }
            ]
          },
          {
            title: 'Bedeutung für die Ahnenforschung',
            items: [
              { text: 'Orthodoxe Einträge von Griechen stehen in den orthodoxen Kirchenbüchern (siehe Reiter „Orthodoxie in Russland“), manchmal mit griechischen Namen und Vatersnamen.' },
              { text: 'Familiennamen enden oft auf -ow (russifiziert) oder behalten griechische Endungen (-idis, -oglu, -opulo).' }
            ]
          },
          {
            title: 'Wussten Sie?',
            items: [
              { text: 'Die Urum sprachen Türkisch, waren aber orthodox: Sprache und Glaube fallen nicht immer zusammen.' }
            ]
          }
        ]
      }
    ]
  },

  en: {
    eyebrow: 'Main',
    title: 'History of Faiths',
    tablistLabel: 'Faiths',
    literatureTitle: 'Literature',
    literature: [
      'Global Anabaptist Mennonite Encyclopedia Online (GAMEO).',
      'Mennonitisches Lexikon (MennLex).'
    ],
    tabs: [
      {
        id: 'germans',
        label: 'Catholics, Lutherans, Mennonites and Baptists',
        intro: 'Germans in Russia belonged to different churches. Faith decided which register an ancestor appears in, in what language the entry was written, and which archive to search.',
        blocks: [
          {
            title: 'How they came to Russia',
            paragraphs: [
              'On 22 July 1763 Catherine II signed a manifesto inviting foreigners to settle. It promised freedom of religion, land, tax relief for the first years and exemption from military service. German colonies appeared on the Volga (from 1764) and later on the Black Sea (from 1804).'
            ]
          },
          {
            title: 'Lutherans',
            items: [
              { label: 'Origin', text: 'the Reformation, Martin Luther (1517), the Augsburg Confession (1530).' },
              { label: 'Features', text: 'worship in the mother tongue, Bible and catechism, pastor and church council, a school at the church.' },
              { label: 'In Russia', text: 'the largest German confession. The church was run by the General Consistory in St Petersburg.' },
              { label: 'For genealogy', text: 'church registers of baptisms, marriages and burials, confession lists, confirmation lists.' }
            ]
          },
          {
            title: 'Catholics',
            items: [
              { label: 'Origin', text: 'the Roman Catholic Church under the Pope.' },
              { label: 'In Russia', text: 'Catholics were Poles, Lithuanians and part of the German colonists.' },
              { label: 'For genealogy', text: 'parish registers; patron saints’ names help check dates.' }
            ]
          },
          {
            title: 'Mennonites',
            items: [
              { label: 'Origin', text: 'the Anabaptist movement of the 16th century, named after Menno Simons (1496–1561) of Friesland. They rejected infant baptism, baptised believing adults and refused oaths and weapons.' },
              { label: 'Route', text: 'the Netherlands, then the Vistula region in Prussia, then Russia. First large settlements: Chortitza (1789) and Molotschna (1804) in what is now southern Ukraine.' },
              { label: 'Privileges', text: 'exemption from military service, self-government. They were abolished in the 1870s, and many Mennonites emigrated to North America.' },
              { label: 'Inner development', text: 'in 1860 the Mennonite Brethren Church arose in Molotschna, a revival movement close to the Baptists.' },
              { label: 'For genealogy', text: 'key reference works are the Global Anabaptist Mennonite Encyclopedia Online (GAMEO) and the Mennonitisches Lexikon (MennLex).' }
            ]
          },
          {
            title: 'Baptists',
            items: [
              { label: 'Origin', text: 'a movement of the early 17th century (English congregations in Amsterdam, John Smyth) with baptism of adult believers.' },
              { label: 'In Russia', text: 'from the 1860s in several places at once: the Caucasus (Tiflis, baptism of Nikita Voronin in 1867) and southern Ukraine. German Baptists came from Prussia and Poland.' },
              { label: 'In the USSR', text: 'the All-Union Council of Evangelical Christians-Baptists was created in 1944. Some congregations refused to register and worked underground.' },
              { label: 'For genealogy', text: 'membership lists and baptism records of congregations differ from parish registers; look in congregation archives and family papers.' }
            ]
          },
          {
            title: 'The 20th century',
            paragraphs: [
              'After 1917 church and state were separated and civil registration passed to the registry offices (ZAGS). In 1941–1942 Germans were deported to Siberia, Kazakhstan and Central Asia, and congregations were dissolved. Family sources therefore often start with church books before 1918 and continue with registry and commandant records.'
            ]
          },
          {
            title: 'Did you know?',
            items: [
              { label: 'The pastor as chronicler', text: 'He could be the only literate person in the village, kept the books, taught the children and wrote petitions.' },
              { label: 'Language of records', text: 'One family appears in German, Russian and Latin: compare spellings.' }
            ]
          }
        ]
      },
      {
        id: 'orthodoxy',
        label: 'Orthodoxy in Russia',
        intro: 'Orthodoxy is the faith linked to the parish registers and first documents of many Russian, Ukrainian and Belarusian families.',
        blocks: [
          {
            title: 'Key milestones',
            items: [
              { label: '988', text: 'Baptism of Rus under Prince Vladimir. The church was under the Patriarch of Constantinople.' },
              { label: '15th century', text: 'the fall of Constantinople (1453) and de facto independence of the Moscow church.' },
              { label: '1589', text: 'Patriarchate established in Moscow, first patriarch Job.' },
              { label: '1650s–1660s', text: 'Reforms of Patriarch Nikon. The council of 1666–1667 condemned opponents. The schism followed, and the Old Believers became a separate community.' },
              { label: '1721', text: 'Peter I abolished the patriarchate and founded the Holy Synod. The church became part of state administration.' },
              { label: '1917–1918', text: 'The patriarchate was restored (Patriarch Tikhon). The 1918 decree separated church and state.' },
              { label: '1920s–1930s', text: 'Mass closure of churches and persecution of clergy.' },
              { label: '1943', text: 'Partial restoration of church life.' },
              { label: '1988', text: 'Celebration of the millennium of the Baptism of Rus.' }
            ]
          },
          {
            title: 'What it means for genealogy',
            items: [
              { label: 'Metrical books', text: 'The Synod required records of baptism, marriage and death from 1722. From 1802 books were kept in duplicate, and from 1837 in a single three-part form (births, marriages, deaths). One copy stayed in the parish, the other went to the consistory.' },
              { label: 'Confession lists', text: 'Annual parish lists showing family, age and residence.' },
              { label: 'Revision lists', text: 'A tax census of the taxable population (1719–1858): household members, age and landowner.' },
              { label: 'Old Believers', text: 'Their records were often kept separately, sometimes without state registration.' },
              { label: 'After 1918', text: 'Records are kept by the registry offices (ZAGS).' }
            ]
          },
          {
            title: 'Did you know?',
            items: [
              { label: 'Dates in the books', text: 'Until February 1918 Russia used the Julian calendar. Dates differ from today’s by 12–13 days.' },
              { label: 'Name by the saints’ calendar', text: 'A child was named after the saint of the birth or baptism day. This helps check dates.' },
              { label: 'Clergy estate', text: 'Entries about priests and deacons often include family details: the clergy estate is well documented.' }
            ]
          }
        ]
      },
      {
        id: 'greeks',
        label: 'Greeks in Russia',
        intro: 'Greeks came to Russia at different times and by different routes. They are united by the Orthodox faith and the Greek liturgical language, but spoke different dialects.',
        blocks: [
          {
            title: 'Three great streams',
            ordered: true,
            items: [
              { label: 'Nezhin Greeks', text: 'From the 17th century Greek merchants lived in Nezhin (Chernihiv region) with trade privileges.' },
              { label: 'Azov Greeks', text: 'In 1778, on Catherine II’s order, Christians from Crimea were resettled to the Azov region around present-day Mariupol (about 31,000 people in total, around 18,000 of them Greeks). There were two groups: Rumei (spoke a Greek dialect) and Urum (Turkic-speaking but Orthodox). The city of Mariupol was founded.' },
              { label: 'Pontic Greeks', text: 'Settlers from the Black Sea coast and Asia Minor who made their homes in the Caucasus and Transcaucasia.' }
            ]
          },
          {
            title: 'Odessa and the Filiki Eteria',
            paragraphs: [
              'Odessa was an important Greek centre. In 1814 the secret society Filiki Eteria, preparing the liberation of Greece, was founded here. Greek merchants built churches and schools.'
            ]
          },
          {
            title: 'In the 20th century',
            items: [
              { text: 'From the end of 1937 the NKVD’s “Greek operation” affected many Greeks.' },
              { text: 'In June 1944 the Crimean Greeks were deported to Central Asia.' },
              { text: 'In June 1949 the deportation hit Pontic Greeks in the Caucasus.' }
            ]
          },
          {
            title: 'What it means for genealogy',
            items: [
              { text: 'Orthodox records of Greeks are in the Orthodox metrical books (see the tab “Orthodoxy in Russia”), sometimes with Greek names and patronymics.' },
              { text: 'Surnames often end in -ov (Russified) or keep Greek endings (-idis, -oglu, -opulo).' }
            ]
          },
          {
            title: 'Did you know?',
            items: [
              { text: 'The Urum spoke Turkic but were Orthodox: language and faith do not always coincide.' }
            ]
          }
        ]
      }
    ]
  }
};
