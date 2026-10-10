# Как устроено семейное древо MyHeritage (Family view) — по их клиентскому коду, 10.10.2026

Источник: живая страница `/family-trees/martens/<siteId>` под учётной записью владельца; бандл
`NewTreeBundled_vcf0b371….js` (622 КБ, Dojo 1.17.3 + dojox.gfx), объекты `window.newTree`,
`window.NewTree`, ответы API и кэш `localStorage`. Серверный код недоступен — видна только
граница «запрос → ответ». Всё ниже — для понимания механики; переносить их код в GAMLB нельзя.

## 1. Главное: раскладку считает сервер

Клиент НЕ раскладывает дерево. Он делает один запрос

```
GET /FP/API/FamilyTree/get-tree-layout.php
  ?clientVersion=3073&s=<siteId>&familyTreeID=23&familyTreeRev=<ревизия дерева>
  &smartMatchesRev=…&recordMatchesRev=…&clientDate=2026-10-10&rmFilter=<hash>
  &rootID=<внутр. ID корня>&lang=RU&dataLang=DE&treeStyle=1&memberID=<id участника>
  &addMeCards=0&classic=0&maxProximityLevel=1&maxIndividualsAfterPrune=1000
  &shouldFetchCousins=0&shouldFetchDnaInfo=1&shouldFetchSMInfo=1&shouldFetchRMInfo=1
  &isFlatLook=0&isFaceLift=1&pap=1&colorCodes=0&expansionCards=0&treeLocations=0
```

и получает ГОТОВЫЕ координаты карточек и готовые отрезки линий. Параметры:
- `rootID` — кто в центре; `maxProximityLevel` — селектор «поколений» на тулбаре (1, 2 …);
  `maxIndividualsAfterPrune=1000` — потолок карточек в срезе; `shouldFetchCousins` — показывать ли
  двоюродных; `pap` — предпочитать приёмных родителей; `treeStyle=1` — горизонтальные карточки
  (`showVerticalCards` даёт вертикальные); `colorCodes` — цветовая кодировка ветвей.
- `familyTreeRev` — ревизия дерева: меняется при любой правке. Это и ключ кэша: ответ кладётся в
  `localStorage` под полным URL запроса (`getFromLocalStorageOrServer`), повторный показ той же
  персоны с той же ревизией идёт из кэша без сети. При переполнении localStorage старые ключи
  чистятся (`cleanupOldStorage`). Перед запросом по клику клиент сначала спрашивает
  `family-tree-version.php` — не изменилась ли ревизия (`fetchFamilyTreeRev`).

### Формат ответа (реальный пример из кэша, корень Heinrich Jacob Martens)

```json
{"familyTreeSize":2758,"rootIndividualID":"23500019",
 "boundingRect":{"t":-106,"b":552,"l":-90,"r":4996},
 "personCards":[
   {"id":"23500019","n":"Heinrich Jacob Martens, #908489 ♂ (Wernersdorf, Molotschna, South Russia)",
    "ln":"Martens","fn":"Heinrich Jacob","sn":"Heinrich J. M.","mn":"Heinrich Jacob Martens, #908489 ♂",
    "g":"M","a":0,"cc":"","ph":"https://…_96x96/….jpg","phw":96,"phh":96,"phm":false,
    "b":"28 янв 1869","by":1869,"d":"18 окт 1942","dy":1942,
    "SM":1,"SMP":1,"RM":1,"RMP":1,"pf":1,
    "r":{"t":278,"b":380,"l":3010,"r":3230}},
   {"id":23500051,"n":"Jacob Jacob Martens, #63105 ♂","fn":"Jacob Jacob","ln":"Martens","sn":"Jacob J. M.",
    "g":"M","a":0,"p":1,"b":"4 апр 1827","by":1827,"d":"25 май 1904","dy":1904,
    "r":{"t":90,"b":192,"l":2306,"r":2526}},
   {"id":23503046,"n":"Peter Jacob Martens","b":"1864","by":1864,"dd":"Умер", …},
   …],
 "familyConnectors":[
   {"ID":23500017,"w":23500052,"h":23500051,
    "c":[23500053,23503028,23500054,23500055,23500056,23503046,23500057,"23500019",23501322],
    "l":[{"sx":2526,"sy":141,"ex":2560,"ey":141},
         {"sx":2543,"sy":141,"ex":2543,"ey":235},
         {"sx":200,"sy":265,"ex":230,"ey":235,"r":30},
         {"sx":200,"sy":265,"ex":200,"ey":283},
         {"sx":477,"sy":235,"ex":477,"ey":283}, …,
         {"sx":4856,"sy":235,"ex":4886,"ey":265,"r":30},
         {"sx":230,"sy":235,"ex":4856,"ey":235}],
    "s":"Married"},
   {"ID":23500118,"w":23500391,"h":"23500019",
    "l":[{"sx":3261,"sy":322,"ex":3261,"ey":328},{"sx":3230,"sy":325,"ex":3261,"ey":325},
         {"sx":3487,"sy":322,"ex":3487,"ey":328},{"sx":3487,"sy":325,"ex":4499,"ey":325}],
    "s":"Married"}]}
```

Поля карточки (`personCards[]`):
| Поле | Смысл |
|---|---|
| `id` | внутренний ID персоны (строка — корень, число — остальные) |
| `n` / `fn` / `ln` | полное отображаемое имя (включая « #номер ♂ (девичья)»), имя, фамилия |
| `sn` | короткое имя с инициалами «Jacob J. M.» — для мелких зумов |
| `mn` | «среднее» имя (полное без хвоста в скобках) — для средних зумов |
| `g` | пол M/F/U; `a` — 1 = жив (на карточке нет даты смерти) |
| `ph`,`phw`,`phh`,`phm` | миниатюра 96×96 (сервер уже отдаёт нужный размер), флаг «фото участника» |
| `b`,`by`,`d`,`dy`,`dd` | дата рождения текстом (уже на языке интерфейса: «Примерно в 1856»), год; дата смерти, год; `dd` = «Умер/Умерла» без даты |
| `SM`,`SMP`,`RM`,`RMP`,`dna`,`dnaPub` | есть Smart/Record Matches (P = pending), есть ДНК |
| `pf` | число родительских семей (>1 → значок «несколько семей») |
| `p` | 1 = карточка «обрезана» — у персоны есть скрытые родственники → над ней рисуется «гребешок» (ridge) |
| `gh` | «призрак»: та же персона показана второй раз (id вида `23500019_1`) |
| `cc` | код цвета ветви (цветовая кодировка) |
| `r` | ПРЯМОУГОЛЬНИК карточки в единицах раскладки: `t,b,l,r` (всегда 220×102); `f` — множитель размера |
| `addme`, `addmeID` | карточка-заглушка «Добавить отца/мать/…» |

Семья (`familyConnectors[]`): `h` муж, `w` жена, `c` дети по порядку (слева направо = по дате
рождения), `s` статус («Married», «Divorced»…), `l` — список отрезков: прямая (`sx,sy,ex,ey`) или
дуга (`+ r:30`), флаги `dash`/`dot` для пунктира (другой брак). `waURL/waet/way` — годовщина свадьбы.

Из примера видна и сетка: карточки 220×102, ряды `t` = 90 / 278 / 466 (шаг 188), супруги
через 254, братья через 277; линия супругов на `y = t+51`, шина детей на `y = t_детей − 43`,
дуги r=30 на крайних детях; второй брак — отдельный коннектор с короткими «засечками» (6 ед.)
и линией на `t+47`.

## 2. Что делает клиент (`newTree.*`)

| Объект | Роль |
|---|---|
| `newTree.dataAcquisition` | запросы: `getTreeLayout`, `fetchFamilyTreeRev`, `getAdhocMatches`, `discovery-cards-service.php`, `deleteIndividual.php`, `checkIfCanDeleteIndividual.php`; кэш localStorage; хранит `rootIndividualID`, `maxProximityLevel`, ревизии |
| `newTree.genealogy` | модель данных среза: `IndividualsCollection` (по ID), `FamiliesCollection`, коллекции SM/RM/DNA, `numberOfIndividualsInTree` (2758) |
| `NewTree.Data.Individual` | поля `_displayName,_firstName,_lastName,_shortName,_mediumName,_gender,_isAlive,_birthDate/_birthYear,_deathDate/_deathYear/_deathDeceased,_smallThumbURL(+w,h),_colorCode,_ghostCount,_familiesIAmAChildIn,_familiesIAmAParentIn,_crowns,_showCrossForDeath,_isCauseOfDeathHolocaust…` |
| `NewTree.Data.Family` | `getHusbandID/getWifeID/getChildrenIDs/getStatus` |
| `newTree.canvas` (`NewTree.UI.Canvas`) | сцена: `generateDataStructureFromLayoutObject(json)` → `renderTree()`; зум, viewBox, выбор карточки, центрирование, левая панель |
| `NewTree.UI.PersonCard` | рисует одну карточку (имя, даты, фото, иконки, лента, гребешок, карандаш, «+») |
| `NewTree.UI.FamilyConnector` + `Line`/`Arc` | рисует линии семьи одним `<path>` (все сплошные отрезки склеены в одну строку `M…L…A…`), пунктирные — отдельными path |
| `NewTree.UI.Zoomer / Toolbar / LeftPanel / Radar / Mover / Spider` | зум-ползунок, тулбар, боковая панель, мини-карта, панорамирование, «паук» добавления родни |
| `treeColorCodingService`, `treeLocationsService`, `treeMissingFactsService` | надстройки: цветовая кодировка, места, Missing Fact Spotter |

Рендер: один `<svg>` через dojox.gfx; есть режим canvas/HTML-карточек для слабых устройств
(`_renderCardsInHTML`). Координаты из ответа ставятся как есть (`Rect.setTop(round(n.r.t))` …),
общий зум — одна матрица на корневой `<g>`; панорамирование — CSS `translate3d` контейнера.

## 3. Поведение по клику (ничего не вычисляется локально)

- **Клик по карточке** (`recenterAroundIndividual`): если карточка есть в текущем срезе и не «гребешок» —
  она становится выбранной и pivot, камера плавно центрируется (`calculateRelativeToScaleStageRect`
  учитывает ширину открытой левой панели), открывается левая панель (`openCallout`), персона
  добавляется в крошки. Параллельно `fetchFamilyTreeRev` — если ревизия изменилась, срез
  перезапрашивается. Если карточки нет в срезе или это гребешок — `rootID` = персона и новый
  `get-tree-layout`.
- **Клик по гребешку** (`handleRidgeIconClicked`): `rootID` = эта персона, `requestTreeData` → сервер
  отдаёт новый срез вокруг неё («раскрыть ветвь» = перецентрировать).
- **Селектор поколений / настройки** (`setNewOptions`): `maxProximity`, `shouldFetchCousins`,
  `showAddMeCards`, `showDiscoveryCards`, `askForEmail`, `showEditIcon`, `showVitalIcons` (иконки
  ✦/✝ у дат), `showConfirmedMatches`, `showGreetings`, `showAddButton`, `showVerticalCards`,
  `showClassicColors`, `showDeathRibbons` (чёрная лента), `panOnMouseWheel`,
  `preferAdoptiveParents`, `showHints`. Часть — перезапрос с сервера (`t`), часть — перерисовка (`i`/`r`).
- **Левая панель**: отдельный запрос `get-extended-card-content.php?individualID=…&facts=1&photos=1&relatives=1&dna=1&discoveries=1`
  (имя, пол, даты+места, возраст, фото 96×128, отношение к пользователю `relationship`/`path`,
  `bloodRelative`, короны участника, список фото) + GraphQL `individual_data_with_hints_query`
  (`family_groups` [parent / spouse: father, mother, siblings, spouse, children с
  `relationship_description` «Ваш отец», `lifespan` «1939 - 2024»/«Родился: 1961»], `event_facts`
  [BIRT/MARR/… с `date.text`, `year`, `formatted_age` «Возраст: 26», `formatted_place`, `cause_of_death`,
  `relative`, `spouse`, `citations`, `notes`, `media`], `insights` — подсказки).

## 4. Зум и уровни детализации (`zoom2Class`, `getDetailsVisible`) — десктоп

`zoomLevel` 10…130 (шаг 10, по умолчанию 70 = «100 %» на индикаторе? — нет: индикатор показывает
`zoomLevel`; масштаб SVG = zoomLevel/100 × поправка). Класс зума по порогу:

| zoomLevel | класс | что на карточке |
|---|---|---|
| ≥ 90 | Large | полное имя (`fullName`, 13px bold, до 3–4 строк), полные даты с иконками (`fullDates`, 15px / 13px моб.), фото, лента, карандаш, «+», правые иконки, гребешок |
| ≥ 80 | XMedium | `mediumFullName` (14px, до 4 строк) + годы (`dates` 13×1.1) |
| ≥ 70 | Medium | `largeFullName` (15px) + `smallDates` (15px) |
| ≥ 60 | Small | `smallFullName` (17px, среднее имя `mn`, 3 строки) + `smallerDates` (13×1.3 = 16.9px) |
| ≥ 50 | XSmall | только инициалы `sn` (20px) + фото |
| ≥ 40 / ≥ 30 | TSmall / TTSmall | имя (23px / 30px) + фото |
| ≥ 20 | Tiny | только имя (40px), без фото |
| < 20 | XTiny | только tooltip |

То есть при уменьшении масштаба шрифт в единицах карточки РАСТЁТ, а текста становится меньше —
карточка остаётся читаемой на экране. Это объясняет разные font-size (13/17/23px), которые
я видел в SVG при разных зумах.

## 5. Как подгоняется имя (`initName`, `breakStringForDisplay`, `getNameByLevel`)

- Текст начинается с `NAMES_LEFT_OFFSET = 82`, доступная ширина `getNamesMaxWidth` = 220 − 82 − 10 = 128;
  если есть правые иконки — ещё −20 = 108.
- `breakStringForDisplay(text, bold, fontSize, indent, maxWidth, maxRows)` меряет слова скрытым
  `#textBoxForMeasure` (DOM, те же шрифты), набирает строки по словам; слово шире строки
  обрезается бинарным поиском до «…»; если строк больше `maxRows` — последняя получает «…».
- Сначала пробуют среднее имя `mn` (без хвоста «(девичья)»); если вошло меньше чем в `P` строк —
  хвост дописывают обычным (не жирным) шрифтом отдельной строкой («(Dick)»). На мелких зумах —
  `sn` (инициалы). `getNameByLevel(0..4)` — ступени сокращения: полное → имя с инициалами
  → среднее → без хвоста → все слова до инициалов.
- Базовая линия первой строки `y=26`, шаг строк 16 (Large), даты идут сразу под именем:
  `y = namesY + 15·k`, при `showVitalIcons` текст дат сдвинут на 15 вправо (`x=97`), иконки
  рождения/смерти — path в (82, y−11). `alignCardText` центрирует весь текстовый блок по
  вертикали внутри карточки.
- Если смерть без даты, но известно, что умер — на карточке `dd` («Умер»); при одинаковых
  годах склеивается «1824 – 1824». В режиме коротких дат: «1939 – 2024», живые — «1961», умершие
  без дат — «? – ?» (или «Verstorben»/«Умер» с facelift).

## 6. Цвета и стиль (из `NewTree.Data.Facelift` / `Colors`)

- Текущий дизайн — «Facelift»: `cardBorderRadius 8`, `cardBorderThickness 2`, `cardSelectionThickness 3`,
  фон карточки белый, рамка по полу `M #17b4ce / F #fc8181 / U #cccccc`, линии `#999999`,
  гребешок `rgba(40,63,102,.5)` (hover .7), паук белый с «+» `#333`, текст `#000`, даты `#595959`,
  приглушённый `#999999`, силуэт `#e4e2e4`, обводка фото `#cccccc`.
  (То, что у владельца карточки залиты голубым/розовым — вариант «классические цвета»
  `showClassicColors`/`FlatLook`: `maleColor #7fa7c2`, `femaleColor #ee929a`, или цветовая кодировка.)
- Палитра: `MALE #17b4ce`, `FEMALE #fc8181`, `ORANGE #f56932`, `MAGENTA #bb4ece` (ДНК), серые 03…80.
- Лента умершего (`showDeathRibbons`), значок «несколько родительских семей», короны участника,
  иконки SM (зел.), RM (кор.), DNA (фиол.) — всё path-ами из констант бандла.

## 7. Что из этого важно для GAMLB (факты, без предложений)

1. У MyHeritage раскладка — серверная функция с кэшем по ревизии дерева; клиент только рисует
   прямоугольники и отрезки из ответа. В GAMLB раскладку считает фронт (`apps/web-tree`).
2. Срез вокруг корня ограничен `maxProximityLevel` (поколений вверх) и потолком 1000 карточек;
   скрытые ветви помечаются флагом `p` и гребешком; раскрытие = перецентровка.
3. Текст карточки подгоняется измерением DOM-шрифта с тремя формами имени (`n`/`mn`/`sn`),
   не CSS-обрезкой; уровни детализации привязаны к порогам зума.
4. Левая панель — отдельные запросы (факты, родные, фото), не часть раскладки.
5. Даты приходят уже отформатированными на языке интерфейса (`"Примерно в 1856"`, `"Умер"`),
   год отдельно числом.
