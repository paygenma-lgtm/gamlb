# Ключевой сервис ДНК (Vault Transit): включение на боевом сервере

Решение D78 (28.10.2026). Выполняет владелец по шагам, каждый вывод проверяется Стражем до следующего шага.
Все команды — `[SSH, сервер]`, каталог `/var/www/vhosts/gamlb.org/httpdocs/GAMLB-master`, от `root`.
Ключи и токены на экран не выводятся и никому не присылаются: `vault operator init` пишет их прямо в файл на сервере.

**Выбор владельца (D78): все три доли ключа и корневой токен хранятся на сервере**, в файле `/etc/gamlb/vault-unseal/init-output`
(права только `root`, вне git). Vault открывается сам после перезапуска сервера. Это слабее раздельного хранения:
кто получит доступ к серверу под `root`, получит и ключи, и файлы; потеря диска сервера без внешней копии файла
`init-output` навсегда закроет все ДНК-файлы. Рекомендуется (не обязательно) хранить дополнительную копию файла
`init-output` вне сервера в надёжном месте. Оценка этого решения — при правовой проверке готового проекта (D61).

Пока шаги не выполнены, загрузка ДНК отвечает `503 DNA_KMS_UNAVAILABLE`, файл не сохраняется.

## Шаг 0. Свежий бэкап

```
/usr/local/bin/gamlb-backup.sh; echo "код выхода: $?"; tail -n 5 /var/log/gamlb-backup.log
```

Дальше только при коде выхода 0 и `ИТОГ OK` с сегодняшней датой.

## Шаг 1. Обновить код (в нём сервисы `vault` и `vault-unseal` и переменные для `api`)

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && git status --short && git pull --ff-only && git log -1 --oneline && docker compose config -q && echo CONFIG_OK && grep -c $'\r' ops/dna-kms/unseal-loop.sh
```

Ожидается: пустой `git status`, `CONFIG_OK` и `0` в конце (скрипт без окончаний Windows; иначе распечатыватель не запустится).

## Шаг 2. TLS-сертификат Vault (самоподписанный, внутри сети compose)

Сначала проверить пользователя `vault` в образе (ожидается `uid=100(vault) gid=1000(vault)`) и версию openssl (нужна 1.1.1 или новее):

```
docker run --rm --entrypoint id hashicorp/vault:1.17 vault; openssl version
```

Если uid или gid другие, в команде `chown` ниже подставить их. Каталоги и права, сертификат на 10 лет для имён `vault`, `localhost`, `127.0.0.1`:

```
mkdir -p /etc/gamlb/vault-tls /etc/gamlb/secrets && chmod 755 /etc/gamlb/vault-tls && chmod 700 /etc/gamlb/secrets
```

```
openssl req -x509 -newkey rsa:4096 -sha256 -days 3650 -nodes -keyout /etc/gamlb/vault-tls/vault-key.pem -out /etc/gamlb/vault-tls/vault.pem -subj "/CN=vault" -addext "subjectAltName=DNS:vault,DNS:localhost,IP:127.0.0.1"
```

Ключ читает только пользователь `vault` внутри контейнера; `api` получает только сертификат как доверенный:

```
chown 100:1000 /etc/gamlb/vault-tls/vault-key.pem && chmod 600 /etc/gamlb/vault-tls/vault-key.pem && cp /etc/gamlb/vault-tls/vault.pem /etc/gamlb/secrets/vault-ca.pem && ls -l /etc/gamlb/vault-tls /etc/gamlb/secrets
```

## Шаг 3. Адрес сервиса в `.env` (токена там нет)

Перевод строки перед записью защищает последнюю переменную `.env`, если она была без него:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && grep -q '^DNA_KMS_URL=' .env || printf '\nDNA_KMS_URL=https://vault:8200\n' >> .env; grep '^DNA_KMS' .env
```

## Шаг 4. Запустить Vault

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose up -d vault && sleep 5 && docker compose logs --tail=15 vault
```

Ожидается, что сервис запущен и ждёт инициализации (`core: security barrier not initialized`). При ошибке прав на ключ (`permission denied`) — остановиться и прислать вывод.

```
docker compose exec -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault status
```

Ожидается `Initialized false`, `Sealed true`.

## Шаг 5. Инициализация: три доли, порог две; вывод идёт в файл, не на экран

Сначала убедиться, что Vault ещё не инициализирован и на диске есть место:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose exec -T -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault status -format=json | grep '"initialized"'; df -h /etc | tail -n 1
```

Продолжать только при `"initialized": false`. Если `true`, а файла `init-output` нет — остановиться и ничего не удалять, нужно решение владельца.
Лучше выполнять в сеансе, который переживёт обрыв связи (`tmux`/`screen` без записи в файл).

Команда не выполнится, если уже есть файл `init-output` или временный `init-output.part` (повторная инициализация невозможна,
а единственную копию долей затирать нельзя), а `set -C` (noclobber) не даёт перезаписать существующий файл даже по ошибке.
`umask` действует только внутри скобок; вывод пишется во временный файл и затем переименовывается.
**Если команда оборвалась на середине или остался файл `init-output.part` — не повторять шаг, остановиться и сообщить мне.**

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && test ! -e /etc/gamlb/vault-unseal/init-output && test ! -e /etc/gamlb/vault-unseal/init-output.part && (set -C; umask 077; mkdir -p /etc/gamlb/vault-unseal; docker compose exec -T -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault operator init -key-shares=3 -key-threshold=2 > /etc/gamlb/vault-unseal/init-output.part) && test "$(grep -c '^Unseal Key' /etc/gamlb/vault-unseal/init-output.part)" = 3 && mv /etc/gamlb/vault-unseal/init-output.part /etc/gamlb/vault-unseal/init-output && grep -c '^Unseal Key' /etc/gamlb/vault-unseal/init-output && ls -l /etc/gamlb/vault-unseal
```

Ожидается `3` (три доли) и файл `init-output` с правами `-rw-------` для `root`. Содержимое файла не выводить (`cat` не выполнять).
Сеанс SSH не должен записываться (`script`, лог терминала). Дополнительную копию файла `init-output` вне сервера лучше сделать сейчас.

## Шаг 6. Авто-распечатывание

Контейнер `vault-unseal` раз в 15 секунд проверяет Vault и вводит две доли из файла:

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose up -d vault-unseal && sleep 25 && docker compose ps && docker compose logs --tail=10 vault-unseal
```

Проверка:

```
docker compose exec -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault status
```

Ожидается `Initialized true`, `Sealed false`. Если `Sealed true` — остановиться и прислать вывод (ключи не присылать).

## Шаг 7. Включить Transit, создать ключ, политику и токен приложения

Нужна оболочка bash (`echo $SHELL` показывает `/bin/bash`). Корневой токен берётся из файла в переменную сеанса, на экран не выводится:

```
VAULT_TOKEN=$(awk '/^Initial Root Token:/ {print $NF}' /etc/gamlb/vault-unseal/init-output); export VAULT_TOKEN; test -n "$VAULT_TOKEN" && echo "токен получен"
```

Одной командой на каждый шаг:

```
docker compose exec -e VAULT_TOKEN -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault secrets enable transit
```

```
docker compose exec -e VAULT_TOKEN -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault write -f transit/keys/gamlb-dna type=aes256-gcm96 exportable=false allow_plaintext_backup=false
```

```
docker compose exec -T -e VAULT_TOKEN -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault policy write gamlb-dna - < /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master/ops/dna-kms/gamlb-dna-policy.hcl
```

Токен приложения пишется во временный файл и только потом переименовывается, на экран не выводится, права только для `root`.
Команда не выполнится, если файл токена уже есть (чтобы не затереть рабочий токен); `umask` действует только внутри скобок:

```
test ! -e /etc/gamlb/secrets/gamlb-dna-transit-token && test ! -e /etc/gamlb/secrets/gamlb-dna-transit-token.part && (set -C; umask 077; docker compose exec -T -e VAULT_TOKEN -e VAULT_ADDR=https://127.0.0.1:8200 -e VAULT_CACERT=/vault/tls/vault.pem vault vault token create -policy=gamlb-dna -no-default-policy -orphan -ttl=87600h -field=token > /etc/gamlb/secrets/gamlb-dna-transit-token.part) && test -s /etc/gamlb/secrets/gamlb-dna-transit-token.part && mv /etc/gamlb/secrets/gamlb-dna-transit-token.part /etc/gamlb/secrets/gamlb-dna-transit-token && wc -c /etc/gamlb/secrets/gamlb-dna-transit-token; unset VAULT_TOKEN
```

Размер файла токена должен быть около 90–100 байт (`cat` не выполнять). Токен и сертификат рассчитаны на 10 лет: перевыпуск в 2036 году.

## Шаг 8. Подключить `api`

Пересборка не нужна: образ `api` на боевом собран 28.10.2026 из `6b4e834` (в нём уже код ключевого сервиса, PR #127);
меняются только переменные окружения и монтирование, поэтому контейнер `api` пересоздаётся без `--build`.
Миграции 030–037 на боевой уже применены (проверено `migrate.js check`, 28.10.2026). На время пересоздания сайт ненадолго недоступен.
Если после запуска остаётся 502, выполнить `docker compose restart web`.

```
cd /var/www/vhosts/gamlb.org/httpdocs/GAMLB-master && docker compose up -d --no-build api && sleep 8 && docker compose ps && docker compose logs --tail=20 api
```

В журнале `api` — `GAMLB API listening`, предупреждений про сертификат нет.

## Шаг 9. Проверка

Загрузить в кабинете небольшой ДНК-файл. Ошибки `DNA_KMS_UNAVAILABLE` быть не должно.

## Шаг 10. Копия хранилища Vault (обязательно)

Без хранилища и без файла `init-output` ДНК-файлы не открыть никогда. Хранилище зашифровано, поэтому копия лежит рядом с остальными.
Делать сразу после шага 7, пока никто не загружает ДНК (хранилище при копировании не должно меняться).
Том берётся у самого контейнера (`--volumes-from`, только чтение), поэтому имя тома угадывать не нужно; образ уже есть на сервере.
Архив пишется во временный файл, получает права `600` и проверяется чтением:

```
docker run --rm -e D="$(date +%F)" --entrypoint sh --volumes-from gamlb-vault:ro -v /var/backups/gamlb:/b hashicorp/vault:1.17 -c 'tar czf /b/vault.part -C /vault/file . && mv /b/vault.part /b/vault-$D.tar.gz && chmod 600 /b/vault-$D.tar.gz' && tar tzf /var/backups/gamlb/vault-$(date +%F).tar.gz | head -n 5 && ls -lh /var/backups/gamlb/vault-*.tar.gz
```

С 13.11.2026 ночной скрипт `gamlb-backup.sh` сам снимает такую копию на ходу (файл `vault-ГГГГ-ММ-ДД.tar.gz` в том же каталоге) и
хранит четырнадцать последних, так что чистка трогает и файлы `vault-*`, сделанные руками, сверх этого срока. Нужную ручную копию
перед этим надо перенести в другое место. Команда выше остаётся для первой копии сразу после шага 7.
Копия лежит на том же сервере: от потери сервера не защищает (WORK_PLAN 1.17). Перенос копий на компьютер владельца описан в `ops/README.md`.

## После перезагрузки сервера

Vault закрывается при каждом запуске, контейнер `vault-unseal` открывает его сам в течение примерно 30 секунд
(ДНК за это время отвечает `503`, остальной сайт работает). Если через пару минут `docker compose exec … vault status`
показывает `Sealed true`, остановиться и сообщить (ключи не присылать).

## Что нельзя

- `docker compose down -v`, `docker system prune --volumes`, `docker volume rm` и любое удаление тома хранилища.
- Удалять или менять файл `/etc/gamlb/vault-unseal/init-output`; присылать его содержимое в чат; класть его в git.
- Открывать порт 8200 наружу.
