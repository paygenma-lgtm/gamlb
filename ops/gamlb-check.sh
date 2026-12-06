#!/usr/bin/env bash
# gamlb-check.sh — внутренний сторож сайта gamlb.org.
#
# Запускается cron'ом раз в 5 минут. Ничего не меняет, только проверяет:
#   1. containers — три контейнера запущены (web, api, postgres);
#   2. web        — фронтенд отвечает на 127.0.0.1:8080 (то, что видит прокси);
#   2а. api_ready — API отвечает и достаёт до базы (/api/ready);
#   3. db         — Postgres принимает подключения;
#   4. egress     — контейнер api может достучаться до Google
#                   (ловит стёртые правила Docker, как 11.09.2026);
#   5. disk       — свободно больше 20% (тревога при 10%);
#   5а. search_worker — воркер поиска запущен и не перезапускается сам;
#   6. dna_worker — воркер ДНК запущен и не числится нездоровым.
#
# При сбое — одно письмо на ADMIN_EMAIL со списком всех текущих проблем,
# повтор по той же проблеме не чаще раза в час. При восстановлении — одно
# письмо «восстановлено». Почта уходит через SendGrid напрямую curl'ом,
# минуя контейнер api: сторож не зависит от того, что сторожит.
#
# Настройки берутся из .env проекта: SMTP_HOST, SMTP_PORT, SMTP_USER,
# SMTP_PASS, SMTP_SECURE, SMTP_FROM, ADMIN_EMAIL. Значения в лог не попадают.

set -u

PROJECT_DIR="/var/www/vhosts/gamlb.org/httpdocs/GAMLB-master"
ENV_FILE="$PROJECT_DIR/.env"
STATE_DIR="/var/lib/gamlb-check"
LOG_FILE="/var/log/gamlb-check.log"
REPEAT_SECONDS=3600
# Пороги можно временно переопределить переменной окружения — это нужно
# только для проверки отправки писем: GAMLB_DISK_WARN_FREE=100 bash gamlb-check.sh
DISK_WARN_FREE="${GAMLB_DISK_WARN_FREE:-20}"
DISK_ALERT_FREE="${GAMLB_DISK_ALERT_FREE:-10}"
HOST_LABEL="$(hostname)"

mkdir -p "$STATE_DIR"
touch "$LOG_FILE"

now_epoch="$(date +%s)"
now_text="$(date '+%Y-%m-%d %H:%M:%S')"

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

# ---------- результаты проверок
check_names=()
check_status=()   # ok | fail
check_message=()

record() {
  check_names+=("$1")
  check_status+=("$2")
  check_message+=("$3")
}

# 1. Контейнеры
containers_failed=""
for c in gamlb-web gamlb-api gamlb-postgres; do
  st="$(docker inspect -f '{{.State.Status}}' "$c" 2>/dev/null || echo missing)"
  if [ "$st" != "running" ]; then
    containers_failed="${containers_failed}${c}=${st} "
  fi
done
if [ -z "$containers_failed" ]; then
  record containers ok "все три контейнера запущены"
else
  record containers fail "не запущены: ${containers_failed}"
fi

# 2. Фронтенд через прокси-порт
web_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://127.0.0.1:8080/ 2>/dev/null || echo 000)"
if [ "$web_code" = "200" ]; then
  record web ok "HTTP ${web_code}"
else
  record web fail "127.0.0.1:8080 ответил ${web_code}"
fi

# 2а. Готовность API. 401 или 404 — api собран до появления /api/ready (скрипт
#     обновляется раньше пересборки; старый api на неизвестный путь /api отвечает 401):
#     вывода нет.
ready_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 http://127.0.0.1:8080/api/ready 2>/dev/null || echo 000)"
case "$ready_code" in
  200) record api_ready ok "HTTP 200" ;;
  401|404) ;;
  *)   record api_ready fail "127.0.0.1:8080/api/ready ответил ${ready_code}" ;;
esac

# 3. База
if timeout 15 docker exec gamlb-postgres pg_isready -U gamlb -d gamlb >/dev/null 2>&1; then
  record db ok "pg_isready: принимает подключения"
else
  record db fail "pg_isready: база не отвечает"
fi

# 4. Выход в интернет из контейнера api
egress_out="$(timeout 20 docker exec gamlb-api node -e \
  "fetch('https://www.googleapis.com/oauth2/v3/certs').then(r=>{console.log('HTTP '+r.status)}).catch(e=>{console.log('ERR '+e.message)})" 2>/dev/null || echo 'ERR timeout')"
case "$egress_out" in
  "HTTP 200") record egress ok "Google отвечает 200" ;;
  *)          record egress fail "контейнер api не достучался до Google: ${egress_out}" ;;
esac

# 5. Диск
disk_used="$(df --output=pcent / | tail -n 1 | tr -dc '0-9')"
[ -z "$disk_used" ] && disk_used=0
disk_free=$((100 - disk_used))
if [ "$disk_free" -le "$DISK_ALERT_FREE" ]; then
  record disk fail "ТРЕВОГА: свободно ${disk_free}% (порог ${DISK_ALERT_FREE}%)"
elif [ "$disk_free" -le "$DISK_WARN_FREE" ]; then
  record disk fail "предупреждение: свободно ${disk_free}% (порог ${DISK_WARN_FREE}%)"
else
  record disk ok "свободно ${disk_free}%"
fi

# 5а. Воркер поиска: проверки живости у него нет, поэтому состояние и счётчик перезапусков.
search_info="$(docker inspect -f '{{.RestartCount}} {{.State.Status}}' gamlb-search-worker 2>/dev/null || echo '- missing')"
search_info="$(echo $search_info)"
search_restarts="${search_info%% *}"
search_state="${search_info#* }"
search_file="${STATE_DIR}/search_worker_restarts"
search_previous="$(cat "$search_file" 2>/dev/null || true)"
case "$search_restarts" in
  ''|*[!0-9]*) search_restarts="" ;;
  *)           echo "$search_restarts" > "$search_file" ;;
esac
if [ -n "$search_restarts" ] && [ -n "$search_previous" ] && [ "$search_restarts" -gt "$search_previous" ]; then
  record search_worker fail "воркер поиска перезапускался сам: ${search_previous} → ${search_restarts} (сейчас ${search_state})"
elif [ "$search_state" = "running" ]; then
  record search_worker ok "${search_state}"
else
  record search_worker fail "воркер поиска не запущен: ${search_state}"
fi

# 6. Воркер ДНК: нездоров, если давно не опрашивал очередь или обработка не продвигается.
#    Цикл падений своей проверкой не виден (каждый запуск начинается свежим), поэтому
#    сверяется и счётчик самостоятельных перезапусков с прошлым прогоном.
worker_info="$(docker inspect -f '{{.RestartCount}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' gamlb-dna-worker 2>/dev/null || echo '- missing')"
worker_info="$(echo $worker_info)"
worker_restarts="${worker_info%% *}"
worker_state="${worker_info#* }"
restarts_file="${STATE_DIR}/dna_worker_restarts"
previous_restarts="$(cat "$restarts_file" 2>/dev/null || true)"
case "$worker_restarts" in
  ''|*[!0-9]*) worker_restarts="" ;;
  *)           echo "$worker_restarts" > "$restarts_file" ;;
esac
if [ -n "$worker_restarts" ] && [ -n "$previous_restarts" ] && [ "$worker_restarts" -gt "$previous_restarts" ]; then
  record dna_worker fail "воркер ДНК перезапускался сам: ${previous_restarts} → ${worker_restarts} (сейчас ${worker_state})"
else
  case "$worker_state" in
    "running unhealthy") record dna_worker fail "воркер ДНК нездоров (подробности: docker inspect gamlb-dna-worker)" ;;
    "running starting")  ;; # итог ещё неизвестен: прежний сбой не снимается и новый не заводится
    "running "*)         record dna_worker ok "${worker_state}" ;;
    *)                   record dna_worker fail "воркер ДНК не запущен: ${worker_state}" ;;
  esac
fi

# ---------- отправка письма
send_mail() {
  local subject="$1"
  local body="$2"
  if [ -z "$SMTP_HOST" ] || [ -z "$SMTP_USER" ] || [ -z "$SMTP_PASS" ] || [ -z "$ADMIN_EMAIL" ]; then
    echo "${now_text} MAIL-SKIP: SMTP или ADMIN_EMAIL не заданы в .env" >> "$LOG_FILE"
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
    printf 'From: GAMLB сторож <%s>\r\n' "$SMTP_FROM"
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
  echo "${now_text} MAIL-FAIL: curl не смог отправить письмо через ${SMTP_HOST}" >> "$LOG_FILE"
  return 1
}

# ---------- сравнение с прошлым состоянием, решение об оповещении
alert_lines=""
recovered_lines=""
need_alert=0
overall="OK"
summary=""

for i in "${!check_names[@]}"; do
  name="${check_names[$i]}"
  status="${check_status[$i]}"
  msg="${check_message[$i]}"
  state_file="${STATE_DIR}/fail_${name}"
  summary="${summary}${name}=${status} "

  if [ "$status" = "fail" ]; then
    overall="FAIL"
    alert_lines="${alert_lines}- ${name}: ${msg}"$'\n'
    if [ ! -f "$state_file" ]; then
      need_alert=1
      echo "$now_epoch" > "$state_file"
    else
      last="$(cat "$state_file" 2>/dev/null || echo 0)"
      if [ $((now_epoch - last)) -ge "$REPEAT_SECONDS" ]; then
        need_alert=1
        echo "$now_epoch" > "$state_file"
      fi
    fi
  else
    if [ -f "$state_file" ]; then
      recovered_lines="${recovered_lines}- ${name}: ${msg}"$'\n'
      rm -f "$state_file"
    fi
  fi
done

# ---------- журнал: одна строка на запуск
echo "${now_text} ${overall} ${summary}" >> "$LOG_FILE"
if [ "$overall" = "FAIL" ]; then
  printf '%s' "$alert_lines" | sed "s/^/${now_text}   /" >> "$LOG_FILE"
fi

# ---------- письма
if [ "$need_alert" -eq 1 ]; then
  send_mail "[GAMLB] сбой на ${HOST_LABEL}" \
"Сторож gamlb.org обнаружил проблемы (${now_text} UTC):

${alert_lines}
Повторное письмо по той же проблеме придёт не раньше чем через час.
Журнал: ${LOG_FILE} на сервере ${HOST_LABEL}."
fi

if [ -n "$recovered_lines" ]; then
  send_mail "[GAMLB] восстановлено на ${HOST_LABEL}" \
"Проверки снова проходят (${now_text} UTC):

${recovered_lines}
Журнал: ${LOG_FILE} на сервере ${HOST_LABEL}."
fi

# Код выхода: 0 если всё в порядке, 1 если есть сбой — удобно для ручного запуска.
[ "$overall" = "OK" ]
