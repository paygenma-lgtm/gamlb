# Перевод экрана древа — что проверить в немецком

**Версия: 1.0 · 25.09.2026.** Список для владельца: немецкий у сайта основной, и
формулировки в нём должен утвердить носитель языка, а не исполнитель.

Черновик написан 25.09 вместе со словарём (`apps/web-tree/src/shared/i18n/`).
Две трети строк взяты дословно из словаря кабинета (`apps/web/src/i18n.jsx`,
раздел `de`) — их проверять не нужно, они уже работают на сайте. Ниже только
то, чего в кабинете не было и что написано заново.

---

## Как читать список

Три колонки: ключ, немецкий черновик, русский оригинал. Правьте прямо в
колонке «немецкий», я перенесу в `de.ts`. Можно и самому: файл один, строки
подписаны теми же ключами.

После правки полезно прогнать проверку — она скажет, не разъехались ли языки:

```bash
node apps/web-tree/scripts/i18n-report.mjs
```

---

## Спорные места: термины экрана

| Ключ | Немецкий черновик | Русский |
|---|---|---|
| `toolbar.ancestorChart` | Ahnentafel | Схема предков |
| `toolbar.display` | Kartenansicht | Вид карточек |
| `toolbar.depth` | Tiefe der Linie | Глубина линии |
| `toolbar.showCousins` | Cousins und Cousinen | Двоюродная родня |
| `toolbar.zoomFit` | Ins Fenster einpassen | Вписать в окно |
| `toolbar.visibility` | Sichtbarkeit | Видимость |
| `toolbar.appearance` | Darstellung | Внешний вид |
| `toolbar.displaySettings` | Anzeigeeinstellungen | Настройки отображения |
| `card.expandAncestors` | Vorfahren aufklappen | Развернуть предков |
| `card.collapseAncestors` | Vorfahren zuklappen | Свернуть предков |
| `card.openCard` | Karte öffnen | Открыть карточку |
| `chart.reroot` | Als Ausgangsperson festlegen | Сделать корнем |

`Ahnentafel` — принятый в немецкой генеалогии термин, но у него есть узкое
значение (таблица предков по номерам Соса-Страдоница). Если на экране
подразумевается что-то другое, скажите, поменяю на `Vorfahrendiagramm`.

## Спорные места: карточка и панель

| Ключ | Немецкий черновик | Русский |
|---|---|---|
| `drawer.title` | Karte | Карточка |
| `drawer.sections` | Abschnitte der Karte | Разделы карточки |
| `drawer.privacy` | Privatsphäre | Приватность |
| `drawer.numberMissing` | nicht vergeben | не присвоен |
| `drawer.noYears` | Lebensjahre nicht angegeben | Годы жизни не указаны |
| `card.noName` | Ohne Namen | Без имени |
| `display.ghostButtons` | Schaltflächen zum Hinzufügen von Verwandten | Кнопки добавления родни |
| `display.editIcon` | Schaltflächen in der Kartenecke | Кнопки в углу карточки |
| `display.dimDeceased` | Verstorbene abschwächen | Приглушать умерших |
| `display.completeness` | Vollständigkeit des Profils | Заполненность профиля |

`Karte` для карточки человека может путаться с географической картой. Замены,
если понадобится: `Personenkarte`, `Datenblatt`, `Steckbrief`.

## Спорные места: родня

| Ключ | Немецкий черновик | Русский |
|---|---|---|
| `relative.partner` | Weitere Partnerin oder weiterer Partner | Другой партнёр |
| `relative.partnerHint` | Ehefrau, geschiedene Ehefrau, Lebensgefährtin, … | Жена, бывшая жена, гражданская жена, … |
| `relative.spouse` | Ehepartner | Супруг(а) |

Немецкий не даёт короткой формы «партнёр(ша)», поэтому вышло длинно. Если
длина мешает на кнопке, короткий вариант — просто `Weitere Partnerschaft`.

## Спорные места: сообщения об ошибках

| Ключ | Немецкий черновик | Русский |
|---|---|---|
| `photo.badType` | Diese Datei nimmt der Server nicht an. Geeignet sind JPEG, PNG, WebP, GIF, HEIC. | Такой файл сервер не принимает… |
| `photo.noPerson` | Person nicht gefunden: Die Karte wurde möglicherweise in einem anderen Tab gelöscht. | Человек не найден… |
| `delete.warning` | Die Person und ihre Verbindungen verschwinden vom Bildschirm. Speichern Sie den Stammbaum vorher als Datei: Gelöschtes lässt sich derzeit nicht zurückholen. | Человек и его связи пропадут… |
| `form.dateHint` | Auch ungenau möglich: 1890, um 1912 | Можно неточно: 1890, ок. 1912 |

Обращение везде на «Sie». Если для семейного сайта уместнее «du», скажите —
поменяю разом, это несколько строк.

---

## Род в статусе

По-русски статус зависит от пола: «Умер» и «Умерла». В немецком и английском
различия нет, и оба ключа ведут к одному слову (`Verstorben`, `Deceased`).
Это намеренно: ключи разные, значения совпали. Объединять их нельзя — сломается
русский.

---

## Чего в словаре пока нет

Перевод сделан не целиком. На 25.09 остались непереведёнными (строк):

| Файл | Строк |
|---|---|
| `features/add-person/ui/AddPersonModal.tsx` | 23 |
| `features/edit-person/ui/EditPersonModal.tsx` | 20 |
| `features/tree-access/ui/AccessPanel.tsx` | 5 |
| `features/person-list/ui/PersonListPage.tsx` | 4 |
| `widgets/tree-canvas/ui/TreeCanvas.tsx` | 3 |
| остальные мелкие | 8 |

Ключи для форм в словаре уже заведены (`form.*`), осталось подставить их в
разметку. Это следующий заход; точный список в любой момент печатает
`node apps/web-tree/scripts/i18n-report.mjs`.
