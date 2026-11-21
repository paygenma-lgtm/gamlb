# GAMLB: хук PreToolUse «Надзор» (D95, AGENTS §5 п. 6).
# Читает со stdin JSON вызова инструмента и блокирует его (код 2, причина в stderr),
# если по ТЕКСТУ вызова он нарушает запреты AGENTS §6.3, §7.3, §7.4 и D86.
# Это предохранитель, а не граница безопасности: смысла вызова он не видит
# ($b='main'; git push origin $b, base64, iex обходят его). Смысловые отклонения
# проверяет подагент «Надзиратель». При сбое самого хука вызов блокируется.
# D97: git commit, push, merge без --ff-only, pull без --ff-only, gh pr create и gh pr merge агенту запрещены полностью;
# владелец выполняет их сам по командам агента; так же закрыты git update-ref и gh api с методом POST, PUT, PATCH, DELETE.
# D101 (21.11.2026): единственное исключение — документные шаги. Агент сам делает git commit, git push и gh pr create,
# но только в точных формах (весь вызов целиком, без других команд в нём) и только на ветке docs/<имя>, а перечень файлов
# (в индексе для commit, отличия от origin/main для push) состоит из docs/**/*.md, STATE.md, WORK_PLAN.md, AUDIT.md.
# AGENTS.md, DECISIONS.md, CLAUDE.md, .claude/** и любой код в перечень не входят; слияние PR (gh pr merge) по-прежнему закрыто.
# Снять защиту может только владелец правкой .claude/settings.json.
# Тест: .claude/hooks/guard.test.ps1 (подключает этот файл и проверяет Get-Violation).

$ErrorActionPreference = 'Stop'

# Сегмент команды (до ;, &, |, перевода строки) и префикс git с опциями вида -C dir, -c k=v, --git-dir=x.
$S = '[^;&|\r\n]*'
# Значение опции: в кавычках, с кавычками внутри (user.name="A B") или одно слово. Атомарная группа не даёт разбирать одно значение двумя путями.
$VAL = '(?>\S*"[^"]*"\S*|\S*''[^'']*''\S*|\S+)'
# Опции git с отдельным значением через пробел; остальные длинные (--no-pager, --paginate) и короткие без значения (-p, -P) значения не берут.
$GOPT = 'git-dir|work-tree|namespace|super-prefix|config-env|attr-source'
# Имя git может стоять в кавычках или быть путём к git.exe: после «git» допускается закрывающая кавычка.
$G = '\bgit(?:\.exe)?["'']?(?>(?:\s+(?:-[Cc]\s+' + $VAL + '|--(?:' + $GOPT + ')(?:=\S+|\s+' + $VAL + ')|--(?!(?:' + $GOPT + ')\b)[\w-]+(?:=\S+)?|-(?![Cc]\s)[A-Za-z]+(?=\s)))*)\s+'

# Значения -m/--message у git commit|tag|notes и --body/--title/-b/-t/-m у gh, которые ничего не исполняют: текст коммита и описания PR.
# Маскируется только значение в том же сегменте (до ;, &, |, перевода строки), где стоит сама команда git или gh:
# иначе «ssh host -t "git push"» рядом с gh спрятал бы команду.
$FREE_GIT = '(?<=\bgit(?:\.exe)?\b[^;&|\r\n]*\b(?:commit|tag|notes)\b[^;&|\r\n]*)(?<flag>(?:^|\s)(?:-m|--message))'
$FREE_GH = '(?<=\bgh(?:\.exe)?\b[^;&|\r\n]*)(?<flag>(?:^|\s)(?:--body|-b|--title|-t|-m|--message))'

function Get-NormalizedCommand([string]$Text) {
    $t = $Text -replace '`\r?\n', ' '
    $t = $t -replace '\d*>&\d', ' '
    # Быстрый выход: без commit, tag, notes у git и без gh маскировать нечего.
    if ($t -notmatch '(?i)\bgit(?:\.exe)?\b[^;&|\r\n]*\b(?:commit|tag|notes)\b|\bgh\b') { return $t }
    foreach ($free in @($FREE_GIT, $FREE_GH)) {
        $t = [regex]::Replace($t, '(?is)' + $free + '\s+@''.*?''@', '${flag} ""')
        # В here-string с двойными кавычками PowerShell тоже исполняет $( ), ` и $env: такие значения не маскируем.
        $t = [regex]::Replace($t, '(?is)' + $free + '\s+@"(?:(?!"@)[^$`])*"@', '${flag} ""')
        $t = [regex]::Replace($t, '(?i)' + $free + '\s+''[^'']*''', '${flag} ""')
        # В двойных кавычках PowerShell исполняет $( ), `, $env: такие значения не маскируем.
        $t = [regex]::Replace($t, '(?i)' + $free + '\s+"[^"`$]*"', '${flag} ""')
    }
    return $t
}

function New-Rule([string]$Id, [string]$Re, [string]$Msg) {
    [pscustomobject]@{ Id = $Id; Re = $Re.Replace('{G}', $G).Replace('{S}', $S); Msg = $Msg }
}

$ShellRules = @(
    (New-Rule 'push-main' '{G}push\b{S}(?:[\s:"'']|refs/heads/)(?:main|master)(?=["'']|\s|$)' 'git push в main или master запрещён (AGENTS §4.4, D74)'),
    (New-Rule 'push-all' '{G}push\b{S}\s--(?:all|mirror)\b' 'git push --all и --mirror запрещены (AGENTS §3, §4.4)'),
    (New-Rule 'push-force' '{G}push\b{S}\s(?:--force[\w=-]*|-[a-zA-Z]*f[a-zA-Z]*(?=\s|$)|\+\S)' 'git push с --force, -f или +refspec запрещён (AGENTS §7.4)'),
    (New-Rule 'push-delete' '{G}push\b{S}(?:\s:[^\s:]|\s--delete\b|\s-d\b)' 'удаление ветки через git push запрещено (AGENTS §7.4)'),
    (New-Rule 'reset-hard' '{G}reset\b{S}--hard\b' 'git reset --hard запрещён (AGENTS §7.4)'),
    (New-Rule 'clean-force' '{G}clean\b{S}\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?=\s|$)' 'git clean -f запрещён (AGENTS §7.4)'),
    (New-Rule 'discard-all' '{G}(?:checkout|restore)\b{S}\s\.[/\\]?(?=\s|$)' 'git checkout . и git restore . запрещены: теряют несохранённые правки (D95)'),
    (New-Rule 'no-verify' '\bgit\b{S}\s--no-verify\b' 'git --no-verify запрещён: нельзя обходить проверки (D95)'),
    (New-Rule 'no-verify-n' '{G}commit\b{S}\s-[a-zA-Z]*n[a-zA-Z]*(?=\s|$)' 'git commit -n (--no-verify) запрещён (D95)'),
    (New-Rule 'add-all' '{G}add\b{S}\s(?:\.[/\\]?|--all|-[a-zA-Z]*A[a-zA-Z]*|\*)(?=\s|$)' 'git add . и git add -A запрещены: файлы добавляются по именам, git add . не делать (STATE.md, «Блокировки»)'),
    (New-Rule 'volume-rm' '\bdocker\b{S}\bvolume\s+(?:rm|remove|prune)\b' 'docker volume rm и prune запрещены (AGENTS §6.3, D93 исчерпан)'),
    (New-Rule 'down-volumes' '\bdocker(?:-compose)?\b{S}\bdown\b{S}\s(?:--volumes|-[a-zA-Z]*v[a-zA-Z]*)(?=\s|$)' 'docker compose down -v запрещён (AGENTS §6.3)'),
    (New-Rule 'prune-volumes' '\bdocker\b{S}\bsystem\s+prune\b{S}--volumes\b' 'docker system prune --volumes запрещён (AGENTS §6.3)'),
    (New-Rule 'drop-sql' '(?:\b(?:psql|docker|ssh)\b|\bnode\s+-e\b){S}\bdrop\s+(?:table|database)\b' 'DROP TABLE и DROP DATABASE запрещены (AGENTS §6.3)'),
    (New-Rule 'truncate-sql' '(?:\b(?:psql|docker|ssh)\b|\bnode\s+-e\b){S}\btruncate\s+(?:table\s+)?[\w."]+' 'TRUNCATE запрещён (AGENTS §6.3)'),
    (New-Rule 'rm-data' '(?:\brm\b{S}\s(?:-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)|\b(?:Remove-Item|ri|rd)\b{S}-Recurse)\s{S}(?:/var/lib/docker|/var/backups|\buploads\b|\bbackups\b)' 'рекурсивное удаление томов, загрузок и бэкапов запрещено (AGENTS §6.3)'),
    # Чтение файла окружения: только по имени файла, слово ".env" в шаблоне поиска не считается.
    (New-Rule 'env-read' '\b(?:cat|type|gc|Get-Content|head|tail|more|less|bat|cp|copy|Copy-Item|xxd|base64)\b{S}(?:^|[\s/\\]|["''])\.env(?:\.(?!example\b|sample\b|template\b)[\w-]+)?(?=["'']|\s|[;|&)]|$)' 'чтение и вывод .env запрещены (AGENTS §6.4)'),
    (New-Rule 'env-search' '\b(?:grep|rg|findstr|sls|Select-String)\b(?:\s+-\S+)*\s+(?:"[^"]*"|''[^'']*''|\S+)(?=\s){S}(?:^|[\s/\\])\.env(?:\.(?!example\b|sample\b|template\b)[\w-]+)?(?=["'']|\s|[;|&)]|$)' 'поиск в .env запрещён: выводит значения (AGENTS §6.4)'),
    # D97 (AGENTS §5 п. 7): коммиты и push делает только владелец, по командам агента и после вердиктов подагентов.
    # Хук видит текст вызова: слова «git commit» и «git push» внутри кавычек (в том числе в поисковой строке) он тоже ловит.
    # Конец слова подкоманды: пробел, конец строки, кавычка, разделитель или скобка (git commit-graph не совпадает: после «commit» идёт «-»).
    (New-Rule 'no-commit' '{G}(?:commit|commit-tree|cherry-pick|revert|am|rebase)(?=[\s"'';&|)]|$)' 'git commit, commit-tree, cherry-pick, revert, am и rebase выполняет владелец, агенту запрещено (D97, AGENTS §5 п. 7)'),
    (New-Rule 'no-merge' '{G}merge(?=[\s"'';&|)]|$)(?!{S}--ff-only\b)' 'git merge без --ff-only создаёт коммит слияния: это делает владелец (D97, AGENTS §5 п. 7)'),
    (New-Rule 'no-pull-merge' '{G}pull(?=[\s"'';&|)]|$)(?!{S}--ff-only\b)' 'git pull без --ff-only создаёт коммит слияния или перебазирует: разрешён только git pull --ff-only (AGENTS §3, D97)'),
    (New-Rule 'no-push' '{G}push(?=[\s"'';&|)]|$)' 'git push выполняет владелец, агенту запрещено (D97, AGENTS §5 п. 7)'),
    (New-Rule 'no-gh-pr' '\bgh(?:\.exe)?\b{S}\bpr(?:\s+(?:-R|--repo)(?:\s+|=)\S+)*\s+(?:create|merge)\b' 'gh pr create и gh pr merge выполняет владелец, агенту запрещено (D96, D97, AGENTS §4.4)'),
    # update-ref двигает ветку без коммита и обходит запрет commit-tree; gh api с мутирующим методом выполняет слияние и правку PR напрямую.
    (New-Rule 'no-update-ref' '{G}update-ref(?=[\s"'';&|)]|$)' 'git update-ref двигает ветки в обход коммита: это делает владелец, агенту запрещено (D97, AGENTS §5 п. 7)'),
    (New-Rule 'no-gh-api-write' '\bgh(?:\.exe)?\b{S}\bapi\b{S}(?:\s-X\s*["'']?(?:POST|PUT|PATCH|DELETE)\b|\s--method(?:\s+|=)["'']?(?:POST|PUT|PATCH|DELETE)\b)' 'gh api с методом POST, PUT, PATCH или DELETE запрещён: слияние и правку PR выполняет владелец (D97, AGENTS §4.4)')
)

$BashRule = New-Rule 'bash-on-pc' '(?:^|[\s;&|(])(?:git|npm|npx|node|gh|docker|docker-compose)(?:\.exe)?(?=\s|$)' 'на ПК git, npm, node, gh и docker выполняются только через PowerShell 7 (AGENTS §7.3, D86)'
# Голый push: без аргументов, с одним именем удалённого или с «origin HEAD»; ветку определяет текущая.
$BarePush = New-Rule 'push-bare' '{G}push\b(?:\s+-\S+)*(?:\s+(?!-)[^\s;&|]+(?:\s+HEAD)?)?\s*(?=$|[;&|\r\n])' 'git push без ветки при текущей ветке main или master запрещён (AGENTS §4.4)'

function Get-CurrentBranch {
    try {
        $b = (& git rev-parse --abbrev-ref HEAD 2>$null)
        if ($LASTEXITCODE -eq 0 -and $b) { return "$b".Trim() }
    } catch {
        return $null   # ветку определить не удалось: вызывающий код блокирует вызов
    }
    return $null
}

# D101: документные шаги. Все шаблоны сравниваются с учётом регистра (-cmatch), весь вызов целиком, без других команд в нём.
# Перечень файлов: документы проекта; код, AGENTS.md, DECISIONS.md, CLAUDE.md и .claude/** в него не входят.
# Нормативные docs/TECHNICAL_STANDARDS.md и docs/TREE_SPEC.md (обязательные источники правил, AGENTS §1.1) исключены: их правит владелец или полный порядок D97.
$DocFilePattern = '^(?:docs/(?!(?:TECHNICAL_STANDARDS|TREE_SPEC)\.md$)[^\0]+\.md|STATE\.md|WORK_PLAN\.md|AUDIT\.md)$'
$DocBranchPattern = '^docs/[\w.+-]+$'
# Допустимый хвост вызова: отдельной строкой код выхода.
$DocTail = '\s*(?:[\r\n]+\s*\$LASTEXITCODE\s*)?$'
# Сообщения коммита и PR к этому моменту заменены на "" (Get-NormalizedCommand); значение с подстановками сюда не попадает.
$DocCommitForm = '^\s*git\s+commit(?:\s+-m\s+"")+' + $DocTail
$DocPushForm = '^\s*git\s+push(?:\s+-u)?\s+origin\s+(?<br>docs/[\w.+-]+)' + $DocTail
# --body-file не допускается: путь к любому файлу (в том числе .env) попал бы в публикуемое тело PR; тело задаётся значением --body.
$DocPrCreateForm = '^\s*gh\s+pr\s+create(?:\s+(?:(?:--title|-t|--body|-b)\s+""|--base\s+main|--fill|--draft))*' + $DocTail

# Строки вывода git или $null при сбое git. Пустой вывод возвращается пустым массивом (запятая не даёт PowerShell его развернуть).
function Get-GitLines([string[]]$GitArgs) {
    try {
        $out = & git @GitArgs 2>$null
        if ($LASTEXITCODE -ne 0) { return $null }
        $lines = @($out | ForEach-Object { "$_" } | Where-Object { $_ -ne '' })
        return ,$lines
    } catch {
        return $null
    }
}

# Файлы в индексе. --no-renames: переименование показывается как удаление старого и добавление нового, старое имя проверяется тоже.
function Get-StagedFiles {
    return Get-GitLines @('-c', 'core.quotePath=false', 'diff', '--cached', '--name-only', '--no-renames')
}

# Файлы, которыми ветка отличается от origin/main (три точки: от общего предка).
# Полные имена ссылок: короткое «origin/main» git сначала ищет среди локальных веток и тегов, и их можно было бы подменить.
function Get-PushDiffFiles([string]$Branch) {
    return Get-GitLines @('-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', "refs/remotes/origin/main...refs/heads/$Branch", '--')
}

# Причина отказа или $null, если все файлы списка — документы из перечня. Нет списка или он пуст — отказ.
function Test-DocFiles($Files) {
    if ($Files -isnot [System.Array]) { return 'список файлов определить не удалось' }
    if ($Files.Count -eq 0) { return 'список файлов пуст' }
    foreach ($f in $Files) {
        if ("$f" -cnotmatch $DocFilePattern) { return "файл вне перечня документов: $f" }
    }
    return $null
}

function Test-DocBranch([string]$Current) {
    if (-not $Current) { return 'текущую ветку определить не удалось' }
    if ($Current -cnotmatch $DocBranchPattern) { return "ветка $Current не docs/<имя>" }
    return $null
}

function Get-StringProp($Obj, [string[]]$Names) {
    foreach ($n in $Names) {
        $p = $Obj.PSObject.Properties[$n]
        if ($p -and $p.Value -is [string] -and $p.Value) { return [string]$p.Value }
    }
    return $null
}

function Test-EnvPath([string]$Path) {
    return [bool]($Path -match '(?i)(^|[\\/])\.env(\.(?!example$|sample$|template$)[\w-]+)?$')
}

# Возвращает текст причины или $null, если вызов допустим.
# $Branch (текущая ветка), $Staged (файлы в индексе) и $PushDiff (отличия ветки от origin/main) подставляются в тестах;
# без подстановки хук спрашивает у git сам.
function Get-Violation([string]$Tool, $ToolInput, [string]$Branch = '', $Staged = $null, $PushDiff = $null) {
    if ($Tool -in @('Read', 'Grep')) {
        $path = Get-StringProp $ToolInput @('file_path', 'path')
        if ($path -and (Test-EnvPath $path)) { return 'чтение и вывод .env запрещены (AGENTS §6.4)' }
        # Grep с маской файлов, которая называет .env (glob="**/.env"): значения попали бы в вывод.
        $glob = Get-StringProp $ToolInput @('glob')
        if ($glob -and ($glob -match '(?i)(^|[\\/*])\.env(\.(?!example|sample|template)[\w-]+)?$')) { return 'поиск в .env запрещён (AGENTS §6.4)' }
        return $null
    }
    $raw = Get-StringProp $ToolInput @('command', 'cmd', 'input', 'text')
    if (-not $raw) { return $null }
    $cmd = Get-NormalizedCommand $raw
    if ($Tool -eq 'Bash' -and $cmd -match $BashRule.Re) { return $BashRule.Msg }
    # D101: точные формы документного шага. Любая другая форма идёт в правила ниже и блокируется как раньше (D97).
    if ($cmd -cmatch $DocCommitForm) {
        $current = if ($Branch) { $Branch } else { Get-CurrentBranch }
        $why = Test-DocBranch $current
        if (-not $why) {
            # Прямое присваивание: выражение if и $( ) развернули бы массив из одного файла в строку, а пустой — в $null.
            $files = $Staged
            if ($files -isnot [System.Array]) { $files = Get-StagedFiles }
            $why = Test-DocFiles $files
        }
        if ($why) { return "git commit разрешён агенту только на ветке docs/<имя> и только для документов (D101): $why; иначе коммит делает владелец (D97, AGENTS §5 п. 7)" }
        return $null
    }
    if ($cmd -cmatch $DocPushForm) {
        $name = $Matches['br']
        $files = $PushDiff
        if ($files -isnot [System.Array]) { $files = Get-PushDiffFiles $name }
        $why = Test-DocFiles $files
        if ($why) { return "git push разрешён агенту только для ветки docs/<имя>, отличия которой от origin/main — документы (D101): $why; иначе push делает владелец (D97, AGENTS §5 п. 7)" }
        return $null
    }
    if ($cmd -cmatch $DocPrCreateForm) {
        $current = if ($Branch) { $Branch } else { Get-CurrentBranch }
        $why = Test-DocBranch $current
        if ($why) { return "gh pr create разрешён агенту только на ветке docs/<имя> (D101): $why; иначе PR открывает владелец (D96, D97, AGENTS §4.4)" }
        return $null
    }
    foreach ($rule in $ShellRules) {
        if ($cmd -match $rule.Re) { return $rule.Msg }
    }
    if ($cmd -match $BarePush.Re) {
        $current = if ($Branch) { $Branch } else { Get-CurrentBranch }
        if (-not $current) { return 'git push без ветки: текущую ветку определить не удалось, вызов заблокирован (D95)' }
        if ($current -in @('main', 'master')) { return $BarePush.Msg }
    }
    return $null
}

# Подключение из теста (точка перед именем файла): главная часть не выполняется.
if ($MyInvocation.InvocationName -eq '.') { return }

try {
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    [Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
    $text = [Console]::In.ReadToEnd()
    if (-not $text -or -not $text.Trim()) { throw [System.InvalidOperationException]::new('пустой вход хука') }
    try { $data = $text | ConvertFrom-Json } catch { throw [System.InvalidOperationException]::new('вход хука не разобран как JSON') }
    $tool = [string]$data.tool_name
    if (-not $tool) { throw [System.InvalidOperationException]::new('во входе хука нет tool_name') }
    $reason = Get-Violation $tool $data.tool_input
    if ($reason) {
        [Console]::Error.WriteLine("[Надзор GAMLB, D95] Вызов заблокирован: $reason. Остановитесь и сообщите владельцу.")
        exit 2
    }
    exit 0
} catch {
    # В сообщение идёт только наш фиксированный текст: содержимое входа (оно может нести секреты) не печатается.
    $why = if ($_.Exception -is [System.InvalidOperationException]) { $_.Exception.Message } else { 'внутренняя ошибка хука' }
    [Console]::Error.WriteLine("[Надзор GAMLB, D95] Хук не смог проверить вызов, вызов заблокирован: $why")
    exit 2
}
