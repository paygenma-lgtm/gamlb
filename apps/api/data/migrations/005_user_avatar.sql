-- 005_user_avatar.sql
-- Фотография профиля учётной записи и настройка её видимости.
--
-- Столбец users.avatar уже существовал: раньше в него попадала только ссылка
-- на картинку Google-профиля. Теперь Google-картинка как аватар не используется,
-- а человек загружает своё фото сам. В avatar хранится адрес выдачи,
-- в avatar_file — имя файла на диске.
--
-- Видимость трёхпозиционная, как и видимость дерева рядом в настройках:
--   everyone — фото видят все;
--   only_me  — в своей шапке фото, другим показываются инициалы;
--   nobody   — фото хранится, но не показывается нигде, пока не включат обратно.
--
-- Миграция идемпотентна: повторный прогон безопасен.

alter table users add column if not exists avatar_file text;
alter table users add column if not exists avatar_visibility text not null default 'everyone';

-- Ограничение ставится отдельно: add column if not exists не добавляет check
-- к столбцу, который уже существует после более раннего прогона.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'users'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%avatar_visibility%' loop
    execute format('alter table users drop constraint %I', c);
  end loop;

  update users set avatar_visibility = 'everyone'
   where avatar_visibility is null or avatar_visibility not in ('everyone', 'only_me', 'nobody');

  alter table users add constraint users_avatar_visibility_chk
    check (avatar_visibility in ('everyone', 'only_me', 'nobody'));
end $$;

-- Ссылки на картинки Google больше не используются как аватар: фото загружает
-- сам человек. Внешние адреса очищаются, чтобы в шапке не осталось чужого
-- изображения, которым владелец учётной записи не управляет.
update users set avatar = null
 where avatar is not null and avatar_file is null and avatar not like '/api/%';
