#!/bin/sh
# Авто-распечатывание Vault (D78). Запускается в контейнере vault-unseal из docker-compose.yml.
# /unseal/init-output — вывод `vault operator init` (каталог смонтирован только для чтения): берутся первые две
# строки «Unseal Key N: …»; значения никуда не выводятся. Нет файла или Vault не инициализирован — ждёт.
while true; do
  status=$(vault status -format=json 2>/dev/null)
  if echo "$status" | grep -q '"initialized": *true' && echo "$status" | grep -q '"sealed": *true'; then
    if [ -r /unseal/init-output ]; then
      awk '/^Unseal Key [0-9]+:/ {print $NF}' /unseal/init-output | head -n 2 | while IFS= read -r share; do
        [ -n "$share" ] && vault operator unseal "$share" </dev/null >/dev/null 2>&1
      done
    fi
  fi
  sleep 15
done
