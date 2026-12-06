# test-refresh.ps1 — наполняет домашнюю тестовую копию GAMLB свежими данными
# с продакшна. Запускается в PowerShell из корня репозитория:
#
#   cd C:\GAMLB\GAMLB-master; .\ops\test-refresh.ps1
#
# Что делает:
#   1. на сервере снимает pg_dump боевой базы и архив тома загрузок в /root;
#   2. забирает оба файла по scp в C:\GAMLB\backups\test-refresh\;
#   3. заливает дамп в базу копии (gamlb_test) и распаковывает загрузки
#      в её том — через docker cp, чтобы PowerShell не трогал содержимое
#      файлов (его перенаправления < и > ломают кодировку и бинарные данные).
#
# Копия должна быть запущена: docker compose -f docker-compose.test.yml up -d
# К продакшну обращается только на чтение. Ничего на сервере не меняет,
# кроме двух временных файлов в /root, которые перезаписываются при каждом запуске.

$ErrorActionPreference = 'Stop'

$Server      = 'root@85.215.67.118'
$RemoteDir   = '/var/www/vhosts/gamlb.org/httpdocs/GAMLB-master'
$RemoteDump  = '/root/gamlb-test-refresh.sql'
$RemoteFiles = '/root/gamlb-test-uploads.tar.gz'
$LocalDir    = 'C:\GAMLB\backups\test-refresh'
$Compose     = @('compose', '-f', 'docker-compose.test.yml')

function Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }

if (-not (Test-Path 'docker-compose.test.yml')) {
    throw 'Запускать из корня репозитория: cd C:\GAMLB\GAMLB-master'
}

Step 'Проверяю, что копия запущена'
$running = & docker @Compose ps --services --filter status=running
if (-not ($running -contains 'postgres') -or -not ($running -contains 'api')) {
    throw 'Копия не запущена. Сначала: docker compose -f docker-compose.test.yml up -d --build'
}

Step 'Снимаю дамп и архив загрузок на сервере'
$remoteCmd = "cd $RemoteDir && docker compose exec -T postgres pg_dump -U gamlb -d gamlb --clean --if-exists > $RemoteDump && docker run --rm -v gamlb-master_gamlb_uploads:/data -v /root:/backup alpine tar czf /backup/gamlb-test-uploads.tar.gz -C /data . && ls -lh $RemoteDump $RemoteFiles"
& ssh $Server $remoteCmd
if ($LASTEXITCODE -ne 0) { throw 'Не удалось снять дамп на сервере' }

Step "Забираю файлы в $LocalDir"
New-Item -ItemType Directory -Force -Path $LocalDir | Out-Null
& scp "${Server}:$RemoteDump" "$LocalDir\gamlb-test-refresh.sql"
if ($LASTEXITCODE -ne 0) { throw 'scp дампа не удался' }
& scp "${Server}:$RemoteFiles" "$LocalDir\gamlb-test-uploads.tar.gz"
if ($LASTEXITCODE -ne 0) { throw 'scp загрузок не удался' }

Step 'Заливаю дамп в базу копии gamlb_test'
& docker cp "$LocalDir\gamlb-test-refresh.sql" gamlb-test-postgres:/tmp/refresh.sql
if ($LASTEXITCODE -ne 0) { throw 'docker cp дампа не удался' }
& docker @Compose exec -T postgres psql -U gamlb -d gamlb_test -v ON_ERROR_STOP=1 -q -f /tmp/refresh.sql
$restoreExit = $LASTEXITCODE
& docker @Compose exec -T postgres rm -f /tmp/refresh.sql
if ($restoreExit -ne 0) { throw "Заливка дампа остановлена на первой ошибке (код $restoreExit): копия может быть залита частично" }

Step 'Распаковываю загрузки в том копии'
& docker cp "$LocalDir\gamlb-test-uploads.tar.gz" gamlb-test-api:/tmp/uploads.tar.gz
& docker @Compose exec -T api sh -c 'rm -rf /app/data/uploads/* && tar xzf /tmp/uploads.tar.gz -C /app/data/uploads && rm -f /tmp/uploads.tar.gz && ls /app/data/uploads | wc -l'

Step 'Проверяю результат'
& docker @Compose exec -T postgres psql -U gamlb -d gamlb_test -t -A -c "select 'персон: ' || count(*) from persons union all select 'пользователей: ' || count(*) from users"

Write-Host "`nГотово. Копия наполнена данными продакшна на $(Get-Date -Format 'dd.MM.yyyy HH:mm'). Открывай http://localhost:8081" -ForegroundColor Green
