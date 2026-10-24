-- 034_join_requests.sql
-- Запросы на присоединение к дереву (слова владельца 18.10.2026, образец «Доступ»: «Позволить гостям оставлять
-- запросы на присоединение», «Отправлять мне уведомления о новых запросах»; «гости» у нас — зарегистрированные
-- не участники, D13).
--
-- trees.allow_join_requests   — владелец принимает запросы на присоединение (по умолчанию выкл.).
-- trees.notify_join_requests  — письмо владельцу о новом запросе (по умолчанию выкл.; в письме нет ни имени, ни текста).
-- tree_join_requests          — запрос: user_id просит доступ к дереву tree_id, message до 300 символов (необязательно),
--                               status pending → accepted | declined. Решает только владелец дерева; принятие вставляет
--                               строку в tree_access в той же транзакции (доступ на чтение, как у приглашённого).
--                               Не больше одного pending на пару (частичный уникальный индекс).
--
-- Каскады: удаление запросившего или дерева уносит запросы (право на удаление). decided_by — on delete set null.
-- Лимиты (5 запросов в час на пользователя, пауза 24 часа после решения по той же паре, не больше 20 открытых запросов
-- на пользователя, не больше 10 писем владельцу за сутки) проверяются в коде joinRequests.js, не в базе.
-- Решённые запросы и тексты сообщений хранятся без срока: срок хранения, текст политики конфиденциальности и показ
-- данных умерших и фамилий живых людей запросившему после принятия требуют проверки юристом.
--
-- Миграция только добавляет колонки, таблицу и индексы. Существующие деревья получают false/false, данные не меняются.
-- Порядок выкладки: бэкап «ИТОГ OK» → 033 → эта миграция → пересборка api. Применять к базам только по отдельному
-- слову владельца.
--
-- Откат (только по команде владельца):
--   drop table if exists tree_join_requests;
--   alter table trees drop column if exists notify_join_requests, drop column if exists allow_join_requests;

alter table trees add column if not exists allow_join_requests boolean not null default false;
alter table trees add column if not exists notify_join_requests boolean not null default false;

create table if not exists tree_join_requests (
  id         uuid primary key default gen_random_uuid(),
  tree_id    uuid not null references trees(id) on delete cascade,
  user_id    uuid not null references users(id) on delete cascade,
  message    text check (message is null or char_length(message) between 1 and 300),
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references users(id) on delete set null
);

create unique index if not exists uq_tree_join_requests_pending on tree_join_requests (tree_id, user_id) where status = 'pending';
create index if not exists idx_tree_join_requests_tree on tree_join_requests (tree_id, created_at desc);
create index if not exists idx_tree_join_requests_user on tree_join_requests (user_id, created_at desc);
