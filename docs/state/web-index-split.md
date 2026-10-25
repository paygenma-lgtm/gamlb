# web-index-split — карточка

Обновлено: 24.10.2026. Роль: исполнитель VS Code / Copilot.

**Идентификатор задачи:** `web-index-split`.

**Ветка и база:** `vscode/web-index-split`, базовый HEAD `880f4970f28e856b2979427038b6d033110caf24`; рабочая папка `C:\Users\saber\GAMLB-vscode`. До изменений рабочее дерево было чистым.

**Область:** побайтно скопировать четыре встроенных блока из `apps/web/index.html` в новые файлы; добавить тест равенства исходным срезам и карточку этой задачи. Подключение копий и удаление блоков из `index.html` не входят.

**Слово владельца:** «да» на пересказ данного объёма, 24.10.2026.

**Сделано:** содержимое скопировано без тегов `<style>`/`<script>`, без BOM и без преобразования строк. Скрипты оставлены раздельными; `main.js` — классический скрипт, не ES module. `apps/web/index.html` не изменён.

Не копировались однострочный `<style>` в строке 9 и внешние `<script src>` в строках 14, 15, 16, 23, 24. Inline-обработчики не переносились:

| Строка | Событие | Функция / выражение |
|---:|---|---|
| 1497 | `onclick` | `closeModal()` |
| 1500 | `onclick` | `setLang('de')` |
| 1501 | `onclick` | `setLang('en')` |
| 1502 | `onclick` | `setLang('ru')` |
| 1504 | `onerror` | `this.style.display = 'none'` |
| 1510 | `onclick` | `switchTab('login')` |
| 1511 | `onclick` | `switchTab('register')` |
| 1523 | `onclick` | `submitLogin()` |
| 1524 | `onclick` | `showPanel('forgot')`; затем `return false` |
| 1549 | `onclick` | `submitRegister()` |
| 1561 | `onclick` | `submitVerifyEmail()` |
| 1562 | `onclick` | `resendVerification()`; затем `return false` |
| 1573 | `onclick` | `submitForgotPassword()` |
| 1574 | `onclick` | `showPanel('login')`; затем `return false` |
| 1589 | `onclick` | `submitResetPassword()` |
| 1590 | `onclick` | `showPanel('login')`; затем `return false` |

**Новые файлы:** отмечены `git add -N`, без добавления содержимого в staged index:
- `apps/web/index-split/.gitattributes` — оставлен без изменений; владелец подтвердил включение в объём как настройки точного снимка.
- `apps/web/index-split/styles.css`
- `apps/web/index-split/header-mount.js`
- `apps/web/index-split/main.js`
- `apps/web/index-split/profile-dropdown.js`
- `apps/web/tests/index-split.test.mjs`
- `docs/state/web-index-split.md`

SHA-256 исходных срезов и копий:
- `styles.css` (строки 26–1359, 61 721 байт): `5767538ed7bdf064c5cdd6655e2b960eb8d138802be6303db0b7e0de75f36ef2`
- `header-mount.js` (строки 1367–1378, 963 байта): `4b5f9266f4a86e2dba32b634e751312c1e61a66ab2e771f91eeba784c56d9c6b`
- `main.js` (строки 1596–5219, 224 399 байт): `6fa324d0d6b91ac1a105aa75adb4c20ab5399e04a2a8d0ca90a827a5cc3ad949`
- `profile-dropdown.js` (строки 5223–5251, 984 байта): `6ccb29225503f3a14bee1ed2df3394f5444c0b171df033fc850afd3e0668548e`

**Проверено** (`C:\Users\saber\GAMLB-vscode`, Windows PowerShell 5.1; Node `v22.22.0`, npm `10.9.4`):
- До изменений: `npm.cmd run test:host` — 762/762, 0 ошибок.
- После создания новых файлов: `node --test apps/web/tests/index-split.test.mjs` — 5/5; `npm.cmd run test:host` — 767/767, 0 ошибок.
- `npm.cmd run build:web` — успешно. Предупреждения Vite: три legacy script в `/app.html` без `type="module"`; bundle `app-DvMQZkgj.js` — 811.08 kB, выше предупреждающего порога 500 kB.
- `npm.cmd ci` — успешно; установлено 458 пакетов, проверено 462. npm сообщил 20 уязвимостей зависимостей (11 moderate, 8 high, 1 critical), а также предупреждения об устаревших `text-encoding`, `glob` и `uuid`. Аудит и обновление зависимостей не входят в задачу.
- SHA-256 `apps/web/index.html` до/после: `f20963c0bcab5de448dc44cef3fe121c51dd0656a0b5fd7fd91612eb710f2c17`; размер 306 302 байта и 5 254 LF до/после.
- `git diff --check` — exit code 0 после учёта `.gitattributes`. Важно: `whitespace=-trailing-space` отключает trailing-whitespace-проверку для всех файлов в `apps/web/index-split/`; `-text` сохраняет байты без нормализации. Владелец явно одобрил использование этого файла и указание ограничения в карточке. Исходные копии не редактировались.
- `git status --short --untracked-files=all` — семь новых файлов из списка выше; остальные tracked-файлы без изменений. Staged diff пуст, новые файлы отмечены intent-to-add.

**Не проверено:** визуальное отображение/исполнение новых копий в браузере намеренно не проверялось: они не подключены, а изменение подключения — отдельная задача. Проверяющие агенты не запускались; их запускает главный агент. Не проводились аудит npm-уязвимостей, проверка БД и серверные действия.

**Агенты:** Аналитик, Расчётчик и Контролёр не запускались исполнителем; по AGENTS §5а и D66 их запускает главный агент.

**Предложения решений D:** нет.

**Номера миграций:** не требуются.

**Блокировки и вопросы владельцу:** блокирующих вопросов по этой задаче нет. `npm ci` сообщил об уязвимостях, которые не исследованы и не исправлялись; это отдельный вопрос. Подключение файлов и изменение `index.html` — отдельная следующая задача.

**Отчёт из семи пунктов:** 1) задача — `web-index-split`; 2) четыре блока скопированы без удаления исходника; 3) добавлены `.gitattributes`, четыре копии, тест и эта карточка; 4) проверки перечислены выше, `git diff --check` — код 0, но trailing-space проверка отключена для файлов снимка; Контролёром не проверено; 5) браузерный runtime намеренно не проверен; 6) runtime не изменён, `index.html` сохранён, npm audit не проводился; 7) подключение копий требует отдельной задачи и пересказа владельцу.

**Статус:** реализовано; проверка Контролёром — ПОДТВЕРЖДАЮ по чтению. Базовый SHA: `880f4970f28e856b2979427038b6d033110caf24`. Файлы задачи — семь новых файлов, перечисленных выше; все отмечены `git add -N`, staged diff пуст.
**SHA-256 файлов (Get-FileHash):** `.gitattributes` `0873dfe7a23e1e1676e731031b0fab006ba029e0b2e9072084250d2b2feeb97d`; `header-mount.js` `4b5f9266f4a86e2dba32b634e751312c1e61a66ab2e771f91eeba784c56d9c6b`; `main.js` `6fa324d0d6b91ac1a105aa75adb4c20ab5399e04a2a8d0ca90a827a5cc3ad949`; `profile-dropdown.js` `6ccb29225503f3a14bee1ed2df3394f5444c0b171df033fc850afd3e0668548e`; `styles.css` `5767538ed7bdf064c5cdd6655e2b960eb8d138802be6303db0b7e0de75f36ef2`; `index-split.test.mjs` `7df7286062ed711bb1ae137f91fc2bc14c36b9d05858d7e7c052a7b6654b14e4`.

**Следующий шаг:** владелец передаёт главному агенту слово «готово» для проверки замороженного diff; исполнитель после передачи файлы не меняет.
