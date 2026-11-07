# feat/half-siblings-words — единокровные и единоутробные братья и сёстры

Дата: 07.11.2026. Ветка `feat/half-siblings-words` от `main` `809b3da`. Задача утверждена владельцем словом «Да» на пересказ 07.11.2026.
Статус: **реализовано, проверки пройдены локально; коммит, push и PR — за владельцем (D97).** Вердикты подагентов и хеши итогового состояния (`HEAD`, `write-tree`) — в отчёте сессии, не в этой карточке: правка карточки аннулировала бы вердикты (AGENTS §5 п. 7.2).

## Правило слова

Слово «единокровный» (общий отец) или «единоутробный» (общая мать) ставится только если одновременно:
1. путь родства — «вверх, вниз» (одна связь «родитель» к общему родителю и одна вниз);
2. общий родитель у двоих ровно один;
3. у каждого из двоих записан ещё один, другой родитель;
4. известен пол общего родителя (`male` или `female`).

Иначе слово прежнее («брат», «сестра», «брат или сестра»): дерево неполное, ничего не выдумываем. Два общих родителя (в том числе одного пола) — родство полное. Повторы одинаковой связи не считаются (родители собираются во множество).

## Ключи (6)

`rel-half-brother-paternal`, `rel-half-sister-paternal`, `rel-half-sibling-paternal`, `rel-half-brother-maternal`, `rel-half-sister-maternal`, `rel-half-sibling-maternal`.

| Язык | brother | sister | sibling |
|---|---|---|---|
| RU paternal | Единокровный брат | Единокровная сестра | Единокровный брат или сестра |
| RU maternal | Единоутробный брат | Единоутробная сестра | Единоутробный брат или сестра |
| DE (оба) | Halbbruder | Halbschwester | Halbgeschwister |
| EN (оба) | Half-brother | Half-sister | Half-sibling |

## Что изменено

- `apps/api/src/treeTools.js`: `relationKeyFromPath(kinds, sexes, half = null)`; новые чистые `parentsByChildMap(rels)` и `halfSiblingSide(parentsOf, fromId, toId, sharedParentId, sharedParentSex)`; вспомогательная `halfSideOfPath` для `relationKeyBetween` и `loadRelationKeys` (используют уже загруженные `rels`, запросов к БД по-прежнему 2).
- `apps/web-tree/src/features/relationships/model/relationPath.ts`: те же `relationKeyFromPath(..., half)` и `halfSiblingSide`; `analyzeRelation` передаёт один и тот же `half` в `key` и `reverseKey`.
- `apps/web-tree/src/features/relationships/model/diagramLayout.ts`: необязательный вход `halfSideOf` в `DiagramInput`, используется для подписи стрелки между детьми предка; без него подпись прежняя.
- `apps/web-tree/src/features/relationships/ui/RelationshipsPage.tsx`: передаёт `halfSideOf` (через `halfSiblingSide` на `parentsMap`).
- Слова: `apps/web/src/relationWords.js` и `apps/web-tree/src/features/relationships/model/relationWords.ts` (блоки `FIXED`).
- Группа «Братья и сёстры» в ДНК: `apps/api/src/dnaMatchView.js`, `apps/web/src/features/dna/dnaModel.js`; пол слова: `apps/web/src/features/dna/dnaMatchModel.js`.
- Тесты (новые): `apps/api/tests/half-siblings.test.mjs`; добавлены тесты в `tree-relationships-parity.test.mjs`, `relation-words-labels.test.mjs`, `dna-match-view.test.mjs`, `apps/web/tests/dna-relation-groups.test.mjs`, `apps/web/tests/dna-match-model.test.mjs`, `apps/web-tree/tests/relationships.test.mjs`. Существующие ожидания не менялись и не удалялись (только добавление новых `test(...)`).

## Не менялось

БД и миграции; маршрут `/kinship`; дяди, племянники, двоюродные; сводные по браку (форма `up>spouse>down`); заголовок «Братья/сёстры» в профиле; ДНК-подписи `dna-rel-*`; `dnaRelationCandidates.js`; ключи `kin-*`; `i18n.jsx`; шаблоны и размеры карточек древа; `branchGap` и раскладка (`sugiyamaLayout`).

## Проверки (07.11.2026, на рабочей папке)

- До реализации: 11 новых тестов падали (первый — `SyntaxError: ... does not provide an export named 'halfSiblingSide'`), 80 прежних в тех же файлах проходили.
- После: `npm run test:host` — tests 1386, pass 1386, fail 0 (до задачи на базе — 1370; добавлено 16).
- `npm run typecheck:tree` — код 0; `npm run build:tree` — код 0; `npm run build:web` — код 0.

## Подпись шире просвета схемы (замер)

Замер `canvas.measureText` в браузере приложения, шрифт `12px Inter, "Segoe UI", Arial, sans-serif`, как в `diagramSvg.ts`. Просвет между карточками `branchGap` = 120 px, стрелка между детьми предка без подложки (`arrow.dir = 'right'`), подпись по центру просвета над линией:

| Слово | px (измерено) | эвристика ×7,2 |
|---|---|---|
| единокровный брат | 110,9 | 123 |
| единокровная сестра | 118,0 | 137 |
| единоутробный брат | 116,3 | 130 |
| единоутробная сестра | 123,3 | 144 |
| единокровный брат или сестра | 173,2 | 202 |
| единоутробный брат или сестра | 178,5 | 209 |
| Halbgeschwister | 86,5 | 108 |
| Half-brother | 65,6 | 87 |

Итог: немецкие и английские слова помещаются; русские «брат/сестра» помещаются в 120 px с зазором 9 px и менее, «единоутробная сестра» выходит на 3,3 px; «брат или сестра» (пол человека неизвестен) выходит примерно на 27 px с каждой стороны на края карточек. Дизайн схемы и просвет не менялись; выбор варианта (перенос на две строки, сокращение) — за владельцем.

## Не проверено

Вид схемы на реальном экране gamlb.org с настоящими данными (за владельцем после выкладки): отрисовка экрана «Отношения» в браузере с этими словами в этой сессии не запускалась, замер ширины сделан по тексту, а не по готовой схеме.
