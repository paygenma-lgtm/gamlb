// Настройки ключевого сервиса ДНК в docker-compose.yml (D69): переменные берутся из .env, токена и адреса
// в репозитории нет, каталог секретов смонтирован только для чтения, поведение без настройки — как раньше (503).
// Запуск: node --test apps/api/tests/dna-kms-compose.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const compose = () => fs.readFile(path.join(ROOT, 'docker-compose.yml'), 'utf8');

test('compose: адрес ключевого сервиса пуст по умолчанию и приходит из .env', async () => {
  const text = await compose();
  assert.match(text, /DNA_KMS_URL: \$\{DNA_KMS_URL:-\}/);
});

test('compose: файл токена и имя ключа — переменные с безопасными значениями по умолчанию', async () => {
  const text = await compose();
  assert.match(text, /DNA_KMS_TOKEN_FILE: \$\{DNA_KMS_TOKEN_FILE:-\/run\/secrets\/gamlb-dna-transit-token\}/);
  assert.match(text, /DNA_KMS_KEY_NAME: \$\{DNA_KMS_KEY_NAME:-gamlb-dna\}/);
});

test('compose: каталог секретов смонтирован только для чтения и лежит вне репозитория', async () => {
  const text = await compose();
  assert.match(text, /- \$\{DNA_KMS_SECRETS_DIR:-\/etc\/gamlb\/secrets\}:\/run\/secrets:ro/);
});

test('compose: в файле нет токена, адреса http и разрешения локального http', async () => {
  const text = await compose();
  assert.doesNotMatch(text, /DNA_KMS_ALLOW_LOCAL_HTTP/);
  assert.doesNotMatch(text, /DNA_KMS_URL: *https?:/);
  assert.doesNotMatch(text, /hvs\.|X-Vault-Token|vault:v\d/i);
});

test('compose: Vault — закреплённая версия, порты наружу не публикуются, хранилище на именованном томе', async () => {
  const text = await compose();
  const vault = text.slice(text.indexOf('  vault:'), text.indexOf('  web:'));
  assert.match(vault, /image: hashicorp\/vault:1\.\d+/);
  assert.doesNotMatch(vault, /latest/);
  assert.doesNotMatch(vault, /ports:/, 'порт 8200 наружу не открывается');
  assert.match(vault, /gamlb_vault_data:\/vault\/file/);
  assert.match(vault, /vault\.hcl:\/vault\/config\/vault\.hcl:ro/);
  assert.match(vault, /\/vault\/tls:ro/);
  assert.match(text, /\n  gamlb_vault_data:\n/);
});

test('compose: Vault под профилем (обычный up не поднимает), mlock разрешён', async () => {
  const text = await compose();
  const vault = text.slice(text.indexOf('  vault:'), text.indexOf('  web:'));
  assert.match(vault, /profiles: \["dna-kms"\]/);
  assert.match(vault, /cap_add:\s*\n\s*- IPC_LOCK/);
});

test('compose: распечатыватель под профилем, без портов, каталог долей только для чтения, вне репозитория', async () => {
  const text = await compose();
  const block = text.slice(text.indexOf('  vault-unseal:'), text.indexOf('  web:'));
  assert.match(block, /profiles: \["dna-kms"\]/);
  assert.doesNotMatch(block, /ports:/);
  assert.match(block, /\$\{DNA_KMS_UNSEAL_DIR:-\/etc\/gamlb\/vault-unseal\}:\/unseal:ro/);
  assert.match(block, /unseal-loop\.sh:\/unseal-loop\.sh:ro/);
  assert.match(block, /VAULT_ADDR: https:\/\/vault:8200/);
  assert.match(block, /VAULT_CACERT: \/vault\/tls\/vault\.pem/);
  assert.match(block, /entrypoint: \["sh", "\/unseal-loop\.sh"\]/);
  assert.match(block, /\/vault\/tls:ro/);
  assert.match(block, /depends_on:\s*\n\s*- vault/);
});

test('unseal-loop.sh: доли не выводятся, нет трассировки, читает только /unseal/init-output', async () => {
  const sh = await fs.readFile(path.join(ROOT, 'ops/dna-kms/unseal-loop.sh'), 'utf8');
  assert.doesNotMatch(sh, /set -x|echo "\$share|echo \$share|printf.*\$share/);
  assert.match(sh, /\/unseal\/init-output/);
  assert.match(sh, /vault operator unseal "\$share" <\/dev\/null >\/dev\/null 2>&1/);
  assert.doesNotMatch(sh, /hvs\./);
});

test('RUNBOOK: init пишет в файл без вывода на экран, существующий файл не затирается, токен из файла', async () => {
  const doc = await fs.readFile(path.join(ROOT, 'ops/dna-kms/RUNBOOK.md'), 'utf8');
  assert.match(doc, /test ! -e \/etc\/gamlb\/vault-unseal\/init-output && test ! -e \/etc\/gamlb\/vault-unseal\/init-output\.part && \(set -C; umask 077;/);
  assert.match(doc, /test ! -e \/etc\/gamlb\/secrets\/gamlb-dna-transit-token\.part && \(set -C; umask 077;/);
  assert.match(doc, /-e D="\$\(date \+%F\)"/, 'дата архива передаётся с хоста, не считается в контейнере');
  assert.match(doc, /operator init -key-shares=3 -key-threshold=2 > \/etc\/gamlb\/vault-unseal\/init-output\.part/);
  assert.match(doc, /VAULT_TOKEN=\$\(awk '\/\^Initial Root Token:\/ \{print \$NF\}' \/etc\/gamlb\/vault-unseal\/init-output\)/);
  assert.match(doc, /docker compose up -d vault-unseal/);
  assert.doesNotMatch(doc, /read -s/, 'ключи и токены не вводятся руками');
});

test('RUNBOOK: том копии берётся у контейнера, имя тома не угадывается, права и uid проверяются', async () => {
  const doc = await fs.readFile(path.join(ROOT, 'ops/dna-kms/RUNBOOK.md'), 'utf8');
  assert.doesNotMatch(doc, /gamlb_gamlb_/);
  assert.match(doc, /--volumes-from gamlb-vault:ro/);
  assert.match(doc, /--entrypoint id hashicorp\/vault:1\.17 vault/);
  assert.match(doc, /\(set -C; umask 077;/, 'umask и noclobber только в подоболочке');
  assert.match(doc, /test ! -e \/etc\/gamlb\/secrets\/gamlb-dna-transit-token/, 'существующий токен не затирается');
});

test('vault.hcl: файловое хранилище, TLS-слушатель, без интерфейса и без токенов', async () => {
  const hcl = await fs.readFile(path.join(ROOT, 'ops/dna-kms/vault.hcl'), 'utf8');
  assert.match(hcl, /ui = false/);
  assert.match(hcl, /storage "file"/);
  assert.match(hcl, /tls_cert_file/);
  assert.match(hcl, /tls_key_file/);
  assert.doesNotMatch(hcl, /tls_disable|hvs\./);
});

test('RUNBOOK: нет запрещённых команд и сырых секретов', async () => {
  const doc = await fs.readFile(path.join(ROOT, 'ops/dna-kms/RUNBOOK.md'), 'utf8');
  const code = [...doc.matchAll(/```\n([\s\S]*?)```/g)].map(m => m[1]).join('\n');
  assert.doesNotMatch(code, /down -v|--volumes(?!-from)|volume rm|volume prune|system prune|rm -rf|drop |truncate /i);
  assert.doesNotMatch(code, /hvs\.[A-Za-z0-9]/);
  assert.match(code, /operator init -key-shares=3 -key-threshold=2/);
  assert.doesNotMatch(code, /\bcat\b[^\n]*init-output/, 'содержимое init-output не выводится');
});

test('compose: том базы и загрузок по-прежнему именованные, ничего не пересоздаётся', async () => {
  const text = await compose();
  assert.match(text, /gamlb_postgres_data:\/var\/lib\/postgresql\/data/);
  assert.match(text, /gamlb_uploads:\/app\/data\/uploads/);
});
