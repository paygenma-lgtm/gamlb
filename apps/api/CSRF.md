# Защита от CSRF

Сессия лежит в httpOnly-куке, поэтому браузер прикладывает её и к запросу,
отправленному с чужого сайта. Защита многослойная.

## Слои

1. `sameSite=lax` на сессионной куке — остаётся как был.
2. Проверка `Origin` по белому списку (`FRONTEND_ORIGIN`).
3. Если `Origin` отсутствует — проверка `Referer`.
4. Если нет обоих — учитывается `Sec-Fetch-Site`; `cross-site` отклоняется.
5. Подписанный double-submit токен: значение куки `gamlb_csrf` должно совпасть
   с заголовком `X-CSRF-Token`, подпись HMAC-SHA256 должна быть валидной,
   срок жизни — 12 часов. Сравнение через `crypto.timingSafeEqual`.

`GET`, `HEAD` и `OPTIONS` не проверяются и не изменяют данные.

Исключений нет: `multipart` (документы, GEDCOM, сырые файлы ДНК) обязан
присылать заголовок наравне с остальными запросами.

## Точки входа

- `GET /api/csrf-token` — выдаёт токен и ставит куку. Кука доступна скриптам,
  потому что клиент копирует её в заголовок.
- Middleware стоит после `cookieParser` и `express.json`, до всех маршрутов,
  поэтому покрывает все изменяющие запросы: auth, trees, people, relationships,
  documents, GEDCOM, tree access, messages, admin, archive, sources, backup,
  DNA, community и будущие маршруты истории.

## Клиент

`apps/web/csrf.js` оборачивает `window.fetch` один раз и подключается обеими
страницами: гостевой `index.html` и кабинетом. Для изменяющих запросов к `/api`
он подставляет заголовок, при отсутствии куки сначала запрашивает токен,
а при ответе `403` с кодом `CSRF_*` обновляет токен и повторяет запрос один раз.

`Content-Type` обёртка не выставляет: для `FormData` его ставит браузер сам,
иначе теряется boundary.

## Коды ошибок

| Код | Смысл |
|---|---|
| `CSRF_ORIGIN_NOT_ALLOWED` | `Origin` не из белого списка |
| `CSRF_REFERER_NOT_ALLOWED` | `Referer` не из белого списка |
| `CSRF_CROSS_SITE_REQUEST` | `Sec-Fetch-Site: cross-site` |
| `CSRF_TOKEN_MISSING` | нет заголовка или куки |
| `CSRF_TOKEN_MISMATCH` | заголовок не равен куке |
| `CSRF_TOKEN_INVALID` | подпись неверна или токен просрочен |

## Тесты

```
docker compose exec api node --test tests/csrf.test.mjs
```

База данных не нужна: проверяется само middleware.
