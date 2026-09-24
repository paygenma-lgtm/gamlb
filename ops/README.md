# Эксплуатация gamlb.org

Два скрипта, оба живут в репозитории, оба ставятся на сервер вручную и
запускаются cron'ом от `root`. Ни один из них не меняет сайт: сторож только
смотрит, копия только читает.

| Скрипт | Когда | Что делает | Журнал |
|---|---|---|---|
| `gamlb-check.sh` | каждые 5 минут | проверяет контейнеры, фронтенд, базу, выход в интернет, диск | `/var/log/gamlb-check.log` |
| `gamlb-backup.sh` | раз в сутки ночью | дамп базы и архив загрузок, чистка старых копий | `/var/log/gamlb-backup.log` |

---

## Ночная копия

### Что и куда складывается

Каталог `/var/backups/gamlb`, права `700`, по два файла за ночь:

- `db-ГГГГ-ММ-ДД.sql.gz` — дамп всей базы, `pg_dump` через контейнер `postgres`;
- `uploads-ГГГГ-ММ-ДД.tar.gz` — каталог `/app/data/uploads` из контейнера `api`,
  то есть содержимое тома загрузок: оригиналы документов и миниатюры.

Хранятся четырнадцать последних копий каждого вида, старшие удаляются
скриптом. Файлы, не подходящие под эти два имени, чистка не трогает: дамп,
снятый руками перед миграцией, останется лежать, пока его не уберут сами.

Копия считается сделанной, только если она прошла проверку: архив базы
открывается `gzip -t`, архив загрузок читается `tar tzf`, дамп не короче
десяти килобайт. Пустой том загрузок отмечается как сбой отдельно — именно
так том выглядел утром 20.09.2026.

### Письма

При сбое приходит одно письмо со списком проблем, при первом успехе после
сбоя — одно письмо о возвращении к норме. Почта уходит через SendGrid
напрямую `curl`, минуя контейнер `api`: копия не должна зависеть от того,
что она копирует. Настройки берутся из `.env` проекта.

### Установка на сервере

Выполняется один раз, от `root`, после `git pull`:

```
cp /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master/ops/gamlb-backup.sh /usr/local/bin/gamlb-backup.sh && chmod 700 /usr/local/bin/gamlb-backup.sh && mkdir -p /var/backups/gamlb && chmod 700 /var/backups/gamlb
```

Первый запуск руками, чтобы увидеть результат сразу, а не через сутки:

```
/usr/local/bin/gamlb-backup.sh; echo "код выхода: $?"; ls -lh /var/backups/gamlb; tail -n 20 /var/log/gamlb-backup.log
```

Затем расписание. Команда ниже не открывает редактор и не задваивает строку
при повторном запуске: прежняя строка про `gamlb-backup.sh` убирается, новая
добавляется. Время указано по часам сервера, проверить их можно командой
`timedatectl`:

```
( crontab -l 2>/dev/null | grep -v 'gamlb-backup.sh'; echo '0 23 * * * /usr/local/bin/gamlb-backup.sh' ) | crontab - && crontab -l | grep gamlb
```

---

## Восстановление

### Фотографии и документы

Сначала посмотреть, что в архиве, и только потом распаковывать:

```
tar tzf /var/backups/gamlb/uploads-ГГГГ-ММ-ДД.tar.gz | head -n 20
```

Вернуть всё содержимое в том, поверх существующего, ничего не удаляя:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose exec -T api sh -c 'mkdir -p /app/data/uploads && tar xzf - -C /app/data/uploads' < /var/backups/gamlb/uploads-ГГГГ-ММ-ДД.tar.gz
```

Один файл, если известно его имя в архиве:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose exec -T api tar xzf - -C /app/data/uploads ./имя-файла < /var/backups/gamlb/uploads-ГГГГ-ММ-ДД.tar.gz
```

После возврата файлов пересчитать миниатюры, если они пропадали:
`docker compose exec -T api node scripts/rebuild-thumbnails.js` сначала без
ключей ради отчёта, затем с `--apply`.

### База

Восстановление базы переписывает данные, поэтому порядок такой: сначала снять
свежую копию текущего состояния, потом восстанавливать. Возврат делается в
пустую базу, иначе строки задвоятся.

```
/usr/local/bin/gamlb-backup.sh
```

Шаг 1, остановить тех, кто пишет в базу, и пересоздать её пустой:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose stop web api && docker compose exec -T postgres psql -U gamlb -d postgres -c 'drop database gamlb;' -c 'create database gamlb owner gamlb;'
```

Шаг 2, залить дамп и поднять сайт обратно:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && gunzip -c /var/backups/gamlb/db-ГГГГ-ММ-ДД.sql.gz | docker compose exec -T postgres psql -U gamlb -d gamlb -v ON_ERROR_STOP=1 && docker compose start api web && docker compose logs --tail=30 api
```

После подъёма проверить сайт в браузере и журнал сторожа.

---

## Чего эта копия не закрывает

Копии лежат на том же диске, что и сайт. От ошибочной команды они спасают, от
потери самого сервера или диска — нет. Второй слой делается вне репозитория:
снимки сервера у IONOS. Их наличие и расписание проверяет владелец.

Выгрузка GEDCOM из интерфейса остаётся третьим слоем: это единственная копия,
которая лежит не на сервере, а у владельца.

Список команд, запрещённых на боевом, — в `AGENTS.md`, раздел 11.1.
