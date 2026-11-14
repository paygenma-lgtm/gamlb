#!/usr/bin/env bash
# gamlb-backup.sh — ночная резервная копия сайта gamlb.org.
#
# Зачем он есть. 20.09.2026 на боевом выполнили `docker compose down --volumes`,
# и оба тома были созданы заново пустыми. Базу вернули из дампа, снятого руками
# перед миграцией, а двенадцать загруженных фотографий вернуть было неоткуда:
# копии тома загрузок не существовало. При этом AGENTS §11 уже обещал откат
# «из pg_dump и архива тома». Этот скрипт делает обещанное правдой.
#
# Запускается cron'ом раз в сутки, ночью. Ничего не меняет и не удаляет в
# работающем сайте: читает базу через pg_dump и читает каталог загрузок внутри
# контейнера api. Единственное, что он стирает, — свои же копии старше срока
# хранения, и только в своём каталоге и только по своему шаблону имени.
#
# Что делает:
#   1. проверяет свободное место — на переполненном диске не начинает;
#   2. db      — дамп базы целиком, gzip, проверка целостности `gzip -t`;
#   3. uploads — архив каталога загрузок из тома, проверка `tar tzf`;
#      vault   — архив данных Vault (/vault/file) на ходу, проверка `tar tzf`;
#                контейнер не запущен — шаг пропускается без сбоя;
#   4. сравнение с прошлой ночью: тревога на убыль файлов или дампа;
#   5. чистка  — оставляет KEEP_DAILY последних копий каждого вида;
#   6. письмо при сбое и одно письмо при первом успехе после сбоя.
#
# Настройки почты берутся из .env проекта, как у сторожа `gamlb-check.sh`:
# SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE, SMTP_FROM,
# ADMIN_EMAIL. Значения в журнал не попадают.
#
# Установка на сервере (root):
#   cp ops/gamlb-backup.sh /usr/local/bin/gamlb-backup.sh
#   chmod 700 /usr/local/bin/gamlb-backup.sh
#   расписание без редактора — команда в ops/README.md
# Время cron'а — по часам сервера. Проверить их: timedatectl.
#
# Восстановление из этих копий описано в ops/README.md.

set -u
# pipefail обязателен: копии снимаются конвейером `pg_dump | gzip` и
# `tar | файл`. Без него провал pg_dump остаётся незамеченным, потому что
# код возврата берётся от gzip, а тот успешно упакует пустой поток. Ниже
# есть и вторая проверка, по размеру файла, но полагаться на неё одну нельзя.
set -o pipefail

PROJECT_DIR="/var/www/vhosts/gamlb.org/httpdocs/GAMLB-master"
ENV_FILE="$PROJECT_DIR/.env"
# Каталоги переопределяются переменными окружения: это нужно тесту, который
# проверяет чистку старых копий, не трогая настоящие. На сервере значения
# по умолчанию, ничего задавать не надо.
BACKUP_DIR="${GAMLB_BACKUP_DIR:-/var/backups/gamlb}"
STATE_DIR="${GAMLB_BACKUP_STATE_DIR:-/var/lib/gamlb-backup}"
LOG_FILE="${GAMLB_BACKUP_LOG:-/var/log/gamlb-backup.log}"

# Сколько ежедневных копий держать. Решение владельца 24.09.2026: четырнадцать.
KEEP_DAILY="${GAMLB_BACKUP_KEEP:-14}"

# Ниже этого порога свободного места копия не начинается: заполнить диск
# до конца опаснее, чем пропустить одну ночь. Сторож о диске напишет сам.
DISK_MIN_FREE="${GAMLB_BACKUP_MIN_FREE:-15}"

HOST_LABEL="$(hostname)"
STAMP="$(date '+%Y-%m-%d')"
now_text="$(date '+%Y-%m-%d %H:%M:%S %Z')"

mkdir -p "$BACKUP_DIR" "$STATE_DIR"
chmod 700 "$BACKUP_DIR"
touch "$LOG_FILE"

DB_FILE="${BACKUP_DIR}/db-${STAMP}.sql.gz"
UPLOADS_FILE="${BACKUP_DIR}/uploads-${STAMP}.tar.gz"
VAULT_FILE="${BACKUP_DIR}/vault-${STAMP}.tar.gz"
# Имя контейнера Vault задано в docker-compose.yml (container_name). Обращаться
# к нему по имени, а не через `docker compose`, нужно потому, что сервис живёт в
# профиле dna-kms и без профиля compose его не видит.
VAULT_CONTAINER="gamlb-vault"

# ---------- чтение .env без source (чтобы кавычки и спецсимволы не ломали shell)
get_env() {
  local key="$1"
  grep -E "^${key}=" "$ENV_FILE" 2>/dev/null | head -n 1 | cut -d= -f2- \
    | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

SMTP_HOST="$(get_env SMTP_HOST)"
SMTP_PORT="$(get_env SMTP_PORT)"
SMTP_USER="$(get_env SMTP_USER)"
SMTP_PASS="$(get_env SMTP_PASS)"
SMTP_SECURE="$(get_env SMTP_SECURE)"
SMTP_FROM="$(get_env SMTP_FROM)"
ADMIN_EMAIL="$(get_env ADMIN_EMAIL)"
[ -z "$SMTP_PORT" ] && SMTP_PORT=587
[ -z "$SMTP_FROM" ] && SMTP_FROM="$SMTP_USER"

log() { echo "${now_text} $*" >> "$LOG_FILE"; }

# ---------- чистка старых копий
# Единственное место скрипта, которое что-то удаляет, поэтому оно умышленно
# узкое: только свой каталог, только своё имя файла, только сверх KEEP_DAILY
# последних по времени. Никаких `rm -rf` по каталогу и никаких операций с
# томами Docker — см. запрет в AGENTS §11.
prune() {
  local pattern="$1"
  local kept=0
  local file
  # shellcheck disable=SC2012 — имена задаёт сам скрипт, пробелов в них нет
  for file in $(ls -1t "$BACKUP_DIR"/$pattern 2>/dev/null); do
    kept=$((kept + 1))
    if [ "$kept" -gt "$KEEP_DAILY" ]; then
      rm -f "$file" && log "удалена старая копия: $(basename "$file")"
    fi
  done
}

# Тестовый режим: только чистка, без Docker и без почты. Нужен тесту
# `ops-backup-prune.test.mjs`, чтобы удаление копий было под проверкой.
if [ "${GAMLB_BACKUP_PRUNE_ONLY:-0}" = "1" ]; then
  prune 'db-*.sql.gz'
  prune 'uploads-*.tar.gz'
  prune 'vault-*.tar.gz'
  exit 0
fi

problems=""
fail() {
  problems="${problems}- $1"$'\n'
  log "FAIL $1"
  # В режиме сравнения писать надо в вывод: журнала у теста нет, а решение
  # скрипта должно быть видно.
  [ "${GAMLB_BACKUP_COMPARE_ONLY:-0}" = "1" ] && echo "FAIL $1"
  return 0
}

# ---------- сравнение с прошлой ночью
# Тревога поднимается на убыль, а не на состояние. Первая версия считала сбоем
# сам факт пустого тома загрузок, и на боевом 24.09.2026 выяснилось, что том
# пуст с 20.09: такая проверка слала бы письмо каждую ночь без конца, а письмо,
# которое приходит всегда, перестают читать. Сравнение с прошлой ночью поймало
# бы и сам случай 20.09 — было двенадцать файлов, стало ноль, — и при этом
# молчит, когда файлов просто ещё не загружали.
#
# Запомненное число обновляется всегда, в том числе после тревоги: письмо
# приходит один раз, на переходе, а не каждую ночь после него.
compare_with_previous() {
  local db_size="$1"
  local uploads_count="$2"
  local db_state="${STATE_DIR}/last_db_size"
  local uploads_state="${STATE_DIR}/last_uploads_count"

  if [ -f "$uploads_state" ]; then
    local prev_uploads
    prev_uploads="$(cat "$uploads_state" 2>/dev/null || echo 0)"
    if [ "$uploads_count" -lt "$prev_uploads" ]; then
      fail "загрузки: файлов стало меньше — было ${prev_uploads}, стало ${uploads_count}. Проверьте том до того, как копия за прошлую ночь уйдёт по сроку хранения"
    fi
  fi
  echo "$uploads_count" > "$uploads_state"

  if [ -f "$db_state" ]; then
    local prev_db
    prev_db="$(cat "$db_state" 2>/dev/null || echo 0)"
    # Дамп вдвое меньше вчерашнего означает потерю данных. Обычные колебания
    # объёма на такую величину не набирают.
    if [ "$prev_db" -gt 0 ] && [ "$db_size" -lt $((prev_db / 2)) ]; then
      fail "дамп базы вдвое меньше вчерашнего — было ${prev_db} байт, стало ${db_size}"
    fi
  fi
  echo "$db_size" > "$db_state"
}

# Тестовый режим сравнения: числа подставляются, Docker и почта не нужны.
# Нужен тесту `ops-backup-prune.test.mjs`.
if [ "${GAMLB_BACKUP_COMPARE_ONLY:-0}" = "1" ]; then
  compare_with_previous "${GAMLB_TEST_DB_SIZE:-0}" "${GAMLB_TEST_UPLOADS_COUNT:-0}"
  [ -z "$problems" ]
  exit $?
fi

# ---------- письмо (тот же способ, что у сторожа: SendGrid напрямую curl'ом,
# минуя контейнер api — копия не должна зависеть от того, что она копирует)
send_mail() {
  local subject="$1"
  local body="$2"
  if [ -z "$SMTP_HOST" ] || [ -z "$SMTP_USER" ] || [ -z "$SMTP_PASS" ] || [ -z "$ADMIN_EMAIL" ]; then
    log "MAIL-SKIP: SMTP или ADMIN_EMAIL не заданы в .env"
    return 1
  fi
  local url
  if [ "$SMTP_SECURE" = "true" ]; then
    url="smtps://${SMTP_HOST}:${SMTP_PORT}"
  else
    url="smtp://${SMTP_HOST}:${SMTP_PORT}"
  fi
  local subj_b64
  subj_b64="$(printf '%s' "$subject" | base64 -w0)"
  local tmp
  tmp="$(mktemp)"
  {
    printf 'From: GAMLB копия <%s>\r\n' "$SMTP_FROM"
    printf 'To: <%s>\r\n' "$ADMIN_EMAIL"
    printf 'Subject: =?UTF-8?B?%s?=\r\n' "$subj_b64"
    printf 'Date: %s\r\n' "$(date -R)"
    printf 'MIME-Version: 1.0\r\n'
    printf 'Content-Type: text/plain; charset=UTF-8\r\n'
    printf 'Content-Transfer-Encoding: 8bit\r\n'
    printf '\r\n'
    printf '%s\r\n' "$body"
  } > "$tmp"
  if curl -sS --url "$url" --ssl-reqd \
       --mail-from "$SMTP_FROM" --mail-rcpt "$ADMIN_EMAIL" \
       --user "${SMTP_USER}:${SMTP_PASS}" \
       --upload-file "$tmp" --max-time 30 >/dev/null 2>>"$LOG_FILE"; then
    rm -f "$tmp"
    return 0
  fi
  rm -f "$tmp"
  log "MAIL-FAIL: curl не смог отправить письмо через ${SMTP_HOST}"
  return 1
}

# ---------- 1. место на диске
disk_used="$(df --output=pcent "$BACKUP_DIR" | tail -n 1 | tr -dc '0-9')"
[ -z "$disk_used" ] && disk_used=0
disk_free=$((100 - disk_used))
if [ "$disk_free" -le "$DISK_MIN_FREE" ]; then
  fail "диск: свободно ${disk_free}%, копия не начата (порог ${DISK_MIN_FREE}%)"
  send_mail "[GAMLB] копия не сделана на ${HOST_LABEL}" \
"Ночная копия gamlb.org не начата (${now_text}):

${problems}
Освободите место и запустите вручную: /usr/local/bin/gamlb-backup.sh
Журнал: ${LOG_FILE}"
  exit 1
fi

cd "$PROJECT_DIR" || { log "FAIL нет каталога проекта ${PROJECT_DIR}"; exit 1; }

# ---------- 2. база
# Дамп идёт через docker compose exec -T: без -T команда требует терминала,
# а у cron'а его нет. Пишется во временный файл и только потом переименовывается,
# чтобы прерванная копия не осталась лежать под именем готовой.
db_ok=0
if docker compose exec -T postgres pg_dump -U gamlb -d gamlb 2>>"$LOG_FILE" | gzip -9 > "${DB_FILE}.part"; then
  if gzip -t "${DB_FILE}.part" 2>>"$LOG_FILE"; then
    mv -f "${DB_FILE}.part" "$DB_FILE"
    db_size="$(stat -c '%s' "$DB_FILE")"
    # Пустой или подозрительно маленький дамп — это не копия, а видимость копии.
    if [ "$db_size" -lt 10240 ]; then
      fail "база: дамп подозрительно мал (${db_size} байт)"
    else
      db_ok=1
      log "OK база: ${DB_FILE} (${db_size} байт)"
    fi
  else
    rm -f "${DB_FILE}.part"
    fail "база: архив дампа не прошёл проверку gzip -t"
  fi
else
  rm -f "${DB_FILE}.part"
  fail "база: pg_dump завершился с ошибкой"
fi

# ---------- 3. загрузки
# Архив снимается из контейнера api, где том смонтирован в /app/data/uploads.
# Так не нужно угадывать имя тома (оно зависит от имени проекта compose) и не
# нужен лишний образ: tar есть в alpine-образе api.
uploads_ok=0
if docker compose exec -T api tar czf - -C /app/data/uploads . 2>>"$LOG_FILE" > "${UPLOADS_FILE}.part"; then
  if tar tzf "${UPLOADS_FILE}.part" >/dev/null 2>>"$LOG_FILE"; then
    mv -f "${UPLOADS_FILE}.part" "$UPLOADS_FILE"
    uploads_size="$(stat -c '%s' "$UPLOADS_FILE")"
    uploads_count="$(tar tzf "$UPLOADS_FILE" 2>/dev/null | grep -cv '/$' || true)"
    uploads_ok=1
    log "OK загрузки: ${UPLOADS_FILE} (${uploads_size} байт, файлов: ${uploads_count})"
  else
    rm -f "${UPLOADS_FILE}.part"
    fail "загрузки: архив не распаковывается (tar tzf)"
  fi
else
  rm -f "${UPLOADS_FILE}.part"
  fail "загрузки: не удалось прочитать /app/data/uploads в контейнере api"
fi

# ---------- 3б. том Vault (ключи шифрования ДНК)
# Без этого тома зашифрованные ДНК-файлы из архива загрузок не прочитать: ключ
# каждого файла зашифрован ключом Vault. Копия снимается на ходу: хранилище
# файловое и пишется редко (при смене ключей, политик, токенов), а архив ниже
# проверяется `tar tzf`. Если контейнер Vault не запущен (он включается
# профилем dna-kms), шаг пропускается и сбоем не считается.
#
# В копию попадают только данные хранилища из /vault/file. Ключи
# распечатывания, токен и сертификаты лежат вне репозитория и сюда не
# копируются намеренно: рядом с копией они открыли бы ДНК любому, кто её взял.
vault_ok=0
vault_state="пропущено, контейнер ${VAULT_CONTAINER} не запущен"
if [ "$(docker inspect -f '{{.State.Running}}' "$VAULT_CONTAINER" 2>/dev/null)" = "true" ]; then
  if docker exec "$VAULT_CONTAINER" tar czf - -C /vault/file . 2>>"$LOG_FILE" > "${VAULT_FILE}.part"; then
    if tar tzf "${VAULT_FILE}.part" >/dev/null 2>>"$LOG_FILE"; then
      vault_files="$(tar tzf "${VAULT_FILE}.part" 2>/dev/null | grep -cv '/$' || true)"
      if [ "${vault_files:-0}" -eq 0 ]; then
        rm -f "${VAULT_FILE}.part"
        fail "Vault: в томе нет ни одного файла, копия не сохранена"
        vault_state="сбой"
      else
        mv -f "${VAULT_FILE}.part" "$VAULT_FILE"
        vault_size="$(stat -c '%s' "$VAULT_FILE")"
        vault_ok=1
        vault_state="${VAULT_FILE} (${vault_size} байт, файлов: ${vault_files})"
        log "OK Vault: ${vault_state}"
      fi
    else
      rm -f "${VAULT_FILE}.part"
      fail "Vault: архив не распаковывается (tar tzf)"
      vault_state="сбой"
    fi
  else
    rm -f "${VAULT_FILE}.part"
    fail "Vault: не удалось прочитать /vault/file в контейнере ${VAULT_CONTAINER}"
    vault_state="сбой"
  fi
else
  log "SKIP Vault: контейнер ${VAULT_CONTAINER} не запущен"
fi

# ---------- 4. сравнение с прошлой ночью (функция определена выше)
# Считается только по тому, что действительно снялось: иначе неудачная копия
# запомнила бы ноль и заглушила настоящую тревогу следующей ночью.
if [ "$db_ok" -eq 1 ] && [ "$uploads_ok" -eq 1 ]; then
  compare_with_previous "${db_size:-0}" "${uploads_count:-0}"
fi

# ---------- 5. чистка старых копий (функция определена выше)
prune 'db-*.sql.gz'
prune 'uploads-*.tar.gz'
prune 'vault-*.tar.gz'

db_kept="$(ls -1 "$BACKUP_DIR"/db-*.sql.gz 2>/dev/null | wc -l)"
uploads_kept="$(ls -1 "$BACKUP_DIR"/uploads-*.tar.gz 2>/dev/null | wc -l)"
vault_kept="$(ls -1 "$BACKUP_DIR"/vault-*.tar.gz 2>/dev/null | wc -l)"

# ---------- 6. итог и письма
state_file="${STATE_DIR}/failed"
if [ -n "$problems" ]; then
  log "ИТОГ FAIL (копий: база ${db_kept}, загрузки ${uploads_kept}, Vault ${vault_kept})"
  echo "$(date +%s)" > "$state_file"
  send_mail "[GAMLB] сбой ночной копии на ${HOST_LABEL}" \
"Ночная копия gamlb.org прошла с ошибками (${now_text}):

${problems}
Сделано за эту ночь: база ${db_ok}, загрузки ${uploads_ok}, Vault ${vault_ok} (1 — успешно, 0 — нет или пропущено).
Vault: ${vault_state}
Всего копий в ${BACKUP_DIR}: база ${db_kept}, загрузки ${uploads_kept}, Vault ${vault_kept}.
Журнал: ${LOG_FILE} на сервере ${HOST_LABEL}."
  exit 1
fi

log "ИТОГ OK (копий: база ${db_kept}, загрузки ${uploads_kept}, Vault ${vault_kept})"
if [ -f "$state_file" ]; then
  rm -f "$state_file"
  send_mail "[GAMLB] копия снова делается на ${HOST_LABEL}" \
"Ночная копия gamlb.org прошла без ошибок (${now_text}).

База: ${DB_FILE}
Загрузки: ${UPLOADS_FILE}
Vault: ${vault_state}
Всего копий: база ${db_kept}, загрузки ${uploads_kept}, Vault ${vault_kept}, хранится последних ${KEEP_DAILY}.
Журнал: ${LOG_FILE} на сервере ${HOST_LABEL}."
fi
exit 0
