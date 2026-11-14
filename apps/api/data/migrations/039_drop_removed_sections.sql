-- Удаление таблиц разделов, убранных из проекта 13.11.2026 по решению владельца:
-- форум сообщества (с колониями и вложениями), блог, события сообщества,
-- «История меннонитов» (исторический каталог мест, периоды, маршруты).
-- Данные в этих таблицах удаляются безвозвратно. Применять только после
-- выкладки кода без обращений к ним и после резервной копии базы.
--
-- Номер 039: номер 038 закреплён в docs/migrations-registry.md за неслитой веткой
-- и повторно не выдаётся.
--
-- Не затрагивает таблицы генеалогии: places, events, sources, citations,
-- documents и остальные нужны импорту/экспорту GEDCOM, резервной копии и поиску.
-- Таблица experts остаётся: раздел «Эксперты» сохранён.
--
-- Одним оператором и без cascade: PostgreSQL удалит перечисленные таблицы в
-- порядке внешних ключей, а если на любую из них ссылается таблица вне списка,
-- операция завершится ошибкой, а не удалит чужое молча.
-- Применение к базе требует отдельного одобрения: node scripts/migrate.js up.
drop table if exists
  historical_period_events,
  historical_period_places,
  historical_period_routes,
  historical_events,
  historical_periods,
  place_catalog_route_places,
  place_catalog_routes,
  place_catalog_route_types,
  place_catalog_citations,
  place_catalog_sources,
  place_catalog_names,
  place_catalog_confessions,
  place_catalog,
  forum_attachments,
  forum_posts,
  forum_settlement_suggestions,
  forum_settlements,
  forum_mother_colonies,
  forum_colony_headings,
  forum_topics,
  blog_posts,
  community_events;
