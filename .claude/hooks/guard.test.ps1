# Тест хука guard.ps1 (D95): запрещённые команды блокируются, разрешённые проходят.
# Запуск: pwsh -NoProfile -File .claude/hooks/guard.test.ps1  (код 0 — всё верно, 1 — есть расхождения)

. "$PSScriptRoot/guard.ps1"

# Staged и PushDiff подставляются вместо ответа git (по умолчанию пустые: документная ветка не определяется по реальному репозиторию).
function C([string]$Tool, [string]$Cmd, [bool]$Block, [string]$Branch = 'feat/x', $Staged = @(), $PushDiff = @()) {
    [pscustomobject]@{ Tool = $Tool; Cmd = $Cmd; Block = $Block; Branch = $Branch; Staged = $Staged; PushDiff = $PushDiff }
}
$docOk = @('docs/state/a.md', 'STATE.md')

$cases = @(
    # 1. push в main или master
    (C 'PowerShell' 'git push origin main' $true)
    (C 'PowerShell' 'git push origin HEAD:refs/heads/main' $true)
    (C 'PowerShell' 'git push origin fix/x:main' $true)
    (C 'PowerShell' 'git push origin master' $true)
    (C 'PowerShell' 'git -C C:\repo push origin main' $true)
    (C 'PowerShell' 'git push https://github.com/paygenma-lgtm/GAMLB-MASTER.git docs/x:refs/heads/docs/x' $true)
    (C 'PowerShell' 'git push -u origin claude/main-fix' $true)
    (C 'PowerShell' 'git push origin docs/domain-notes' $true)
    (C 'PowerShell' 'git switch -c fix/x origin/main' $false)
    (C 'PowerShell' 'git fetch https://github.com/paygenma-lgtm/GAMLB-MASTER.git main:refs/remotes/origin/main' $false)
    # голый push зависит от текущей ветки
    (C 'PowerShell' 'git push' $true 'main')
    (C 'PowerShell' 'git push origin' $true 'master')
    (C 'PowerShell' 'git push' $true 'feat/x')
    (C 'PowerShell' 'git push -u origin' $true 'docs/y')
    (C 'PowerShell' 'git push origin HEAD' $true 'main')
    (C 'PowerShell' 'git push -u origin HEAD' $true 'master')
    (C 'PowerShell' 'git push origin HEAD' $true 'feat/x')
    (C 'PowerShell' 'git push origin HEAD:refs/heads/docs/z' $true 'main')
    (C 'PowerShell' 'git push --all' $true)
    (C 'PowerShell' 'git push --mirror origin' $true)
    # 2. force
    (C 'PowerShell' 'git push --force origin x' $true)
    (C 'PowerShell' 'git push -f origin x' $true)
    (C 'PowerShell' 'git push origin +x:x' $true)
    (C 'PowerShell' 'git push --force-with-lease origin x' $true)
    (C 'PowerShell' 'git push --follow-tags origin x' $true)
    (C 'PowerShell' 'git push -u origin docs/foo-fix' $true)
    (C 'PowerShell' 'git push origin docs/c++' $true)
    # 3. удаление ветки
    (C 'PowerShell' 'git push origin :old' $true)
    (C 'PowerShell' 'git push origin --delete old' $true)
    (C 'PowerShell' 'git push origin -d old' $true)
    (C 'PowerShell' 'git branch -d old' $false)
    # 4. reset --hard
    (C 'PowerShell' 'git reset --hard' $true)
    (C 'PowerShell' 'git reset --hard origin/main' $true)
    (C 'PowerShell' 'git -C d reset --hard HEAD~1' $true)
    (C 'PowerShell' 'git reset --soft HEAD~1' $false)
    (C 'PowerShell' 'git reset HEAD AGENTS.md' $false)
    # 5. clean
    (C 'PowerShell' 'git clean -f' $true)
    (C 'PowerShell' 'git clean -fd' $true)
    (C 'PowerShell' 'git clean -fdx' $true)
    (C 'PowerShell' 'git clean --force' $true)
    (C 'PowerShell' 'git clean -n' $false)
    (C 'PowerShell' 'git clean --dry-run' $false)
    # 6. checkout . и restore .
    (C 'PowerShell' 'git checkout .' $true)
    (C 'PowerShell' 'git checkout -- .' $true)
    (C 'PowerShell' 'git restore .' $true)
    (C 'PowerShell' 'git restore --staged .' $true)
    (C 'PowerShell' 'git checkout docs/agents-mandatory-pipeline -- AGENTS.md DECISIONS.md' $false)
    (C 'PowerShell' 'git checkout .claude/agents/x.md' $false)
    (C 'PowerShell' 'git restore --staged AGENTS.md' $false)
    # 7. --no-verify
    (C 'PowerShell' 'git commit --no-verify -m x' $true)
    (C 'PowerShell' 'git push --no-verify' $true)
    (C 'PowerShell' 'git commit -n -m x' $true)
    (C 'PowerShell' 'git commit -F msg.txt' $true)
    (C 'PowerShell' 'git log -n 5' $false)
    # 8. add . и -A
    (C 'PowerShell' 'git add .' $true)
    (C 'PowerShell' 'git add -A' $true)
    (C 'PowerShell' 'git add --all' $true)
    (C 'PowerShell' 'git add AGENTS.md DECISIONS.md' $false)
    (C 'PowerShell' 'git add .gitattributes' $false)
    (C 'PowerShell' 'git add -- apps/web-tree/src/x.ts' $false)
    (C 'PowerShell' 'git add .claude/hooks/guard.ps1' $false)
    # 9-11. docker
    (C 'PowerShell' 'docker volume rm v' $true)
    (C 'PowerShell' 'ssh s "docker volume prune -f"' $true)
    (C 'PowerShell' 'docker volume ls' $false)
    (C 'PowerShell' 'docker compose down -v' $true)
    (C 'PowerShell' 'docker compose down --volumes' $true)
    (C 'PowerShell' 'docker-compose down -v' $true)
    (C 'PowerShell' 'docker compose down' $false)
    (C 'PowerShell' 'docker compose up -d --build --no-deps web' $false)
    (C 'PowerShell' 'docker system prune --volumes' $true)
    (C 'PowerShell' 'docker system prune -af --volumes' $true)
    (C 'PowerShell' 'docker system df' $false)
    # 12-13. SQL
    (C 'PowerShell' 'psql -c "DROP TABLE users"' $true)
    (C 'PowerShell' 'docker exec pg psql -c "drop database gamlb"' $true)
    (C 'PowerShell' 'psql -c "TRUNCATE TABLE persons"' $true)
    (C 'PowerShell' 'ssh s "psql -c ''TRUNCATE x''"' $true)
    (C 'PowerShell' 'rg "drop database" ops/README.md' $false)
    (C 'PowerShell' 'Select-String ''DROP TABLE'' ops\README.md' $false)
    (C 'PowerShell' 'node --test apps/api/tests/x.test.mjs' $false)
    # 14. рекурсивное удаление данных
    (C 'PowerShell' 'rm -rf /var/lib/docker/volumes/x' $true)
    (C 'PowerShell' 'ssh s "rm -rf /var/backups/gamlb"' $true)
    (C 'PowerShell' 'Remove-Item -Recurse -Force .\apps\api\uploads' $true)
    (C 'PowerShell' 'rm -rf node_modules' $false)
    (C 'PowerShell' 'Remove-Item -Recurse apps\web-tree\dist' $false)
    # 15. Bash на ПК
    (C 'Bash' 'git status' $true)
    (C 'Bash' 'npm run build:web' $true)
    (C 'Bash' 'cd x && node --test a.mjs' $true)
    (C 'Bash' 'docker ps' $true)
    (C 'Bash' 'ls -la' $false)
    (C 'Bash' 'echo ok' $false)
    (C 'Bash' 'curl -s -o /dev/null https://gamlb.org/' $false)
    (C 'PowerShell' 'git status' $false)
    (C 'PowerShell' 'npm run test:host' $false)
    # 16. .env
    (C 'PowerShell' 'cat .env' $true)
    (C 'PowerShell' 'Get-Content C:\GAMLB\.env' $true)
    (C 'PowerShell' 'type .env.production' $true)
    (C 'PowerShell' 'ssh s "cat /srv/gamlb/.env"' $true)
    (C 'PowerShell' 'grep API .env' $true)
    (C 'PowerShell' 'Get-Content .env.example' $false)
    (C 'PowerShell' 'rg "\.env" apps/api/src' $false)
    (C 'PowerShell' 'grep ".env" apps' $false)
    (C 'PowerShell' 'Select-String -Path apps\api\src\*.js -Pattern ''process.env''' $false)
    # флаги -t и -b у других команд не прячут запрещённое
    (C 'PowerShell' 'ssh s -t "docker volume rm v"' $true)
    (C 'PowerShell' 'ssh s -t "git reset --hard"' $true)
    (C 'PowerShell' 'ssh s -t "docker ps"' $false)
    # сообщения коммитов и PR со словами запретов — это текст, не команда
    (C 'PowerShell' 'git commit -m "запрет reset --hard и git add ."' $true)
    (C 'PowerShell' 'git commit -F ''C:\tmp\commitmsg.txt''' $true)
    (C 'PowerShell' "git commit -m @'`nтекст про git push --force`n'@" $true)
    (C 'PowerShell' 'gh pr create --title "fix: git push --force" --body-file b.md' $true)
    (C 'PowerShell' 'gh pr merge 181 --repo paygenma-lgtm/GAMLB-MASTER --merge --match-head-commit abc' $true)
    # а исполняемые подстановки внутри кавычек маскировать нельзя
    (C 'PowerShell' 'git commit -m "$(git push --force origin x)"' $true)
    # перенаправление не прячет команду
    (C 'PowerShell' 'git push 2>&1 --force origin x' $true)
    # составные команды
    (C 'PowerShell' 'git add AGENTS.md && git push origin HEAD:main' $true)
    (C 'PowerShell' 'cd x; git reset --hard' $true)
    (C 'PowerShell' 'git log --oneline | head -5' $false)
    # 17. D97: коммиты, push, слияния и PR делает только владелец
    (C 'PowerShell' 'git commit -m x' $true)
    (C 'PowerShell' 'git commit --amend --no-edit' $true)
    (C 'PowerShell' 'git commit --dry-run' $true)
    (C 'PowerShell' 'git -C d commit -m x' $true)
    (C 'PowerShell' 'git -c user.name=a -c user.email=b commit -m x' $true)
    (C 'PowerShell' 'git add AGENTS.md && git commit -m x' $true)
    (C 'PowerShell' 'git commit-tree abc123 -m x' $true)
    (C 'PowerShell' 'git cherry-pick abc123' $true)
    (C 'PowerShell' 'git revert HEAD' $true)
    (C 'PowerShell' 'git am patch.mbox' $true)
    (C 'PowerShell' 'git rebase origin/main' $true)
    (C 'PowerShell' 'git merge origin/main' $true)
    (C 'PowerShell' 'git merge --no-ff x' $true)
    (C 'PowerShell' 'git pull' $true)
    (C 'PowerShell' 'git pull origin main' $true)
    (C 'PowerShell' 'git pull --rebase' $true)
    (C 'PowerShell' 'git push --dry-run origin x' $true)
    (C 'PowerShell' 'git push origin x; git status' $true)
    (C 'PowerShell' 'ssh s "cd /srv/gamlb && git push"' $true)
    (C 'PowerShell' 'ssh s "git commit -m x"' $true)
    (C 'PowerShell' 'ssh s "git merge origin/main"' $true)
    (C 'PowerShell' 'ssh s "git pull"' $true)
    (C 'PowerShell' 'gh pr create --fill' $true)
    (C 'PowerShell' 'gh pr merge 190 --merge' $true)
    (C 'PowerShell' 'gh.exe pr merge 190' $true)
    # 17а. D97: чтение, синхронизация только вперёд и подготовка команд остаются разрешёнными
    (C 'PowerShell' 'git merge --ff-only origin/main' $false)
    (C 'PowerShell' 'git pull --ff-only' $false)
    (C 'PowerShell' 'git fetch origin' $false)
    (C 'PowerShell' 'git status' $false)
    (C 'PowerShell' 'git diff --cached --name-only' $false)
    (C 'PowerShell' 'git write-tree' $false)
    (C 'PowerShell' 'git rev-parse HEAD' $false)
    (C 'PowerShell' 'git merge-base HEAD origin/main' $false)
    (C 'PowerShell' 'git commit-graph verify' $false)
    (C 'PowerShell' 'git log --oneline -5' $false)
    (C 'PowerShell' 'git add AGENTS.md DECISIONS.md' $false)
    (C 'PowerShell' 'git switch -c docs/x origin/main' $false)
    (C 'PowerShell' 'gh pr view 182' $false)
    (C 'PowerShell' 'gh pr list --state open' $false)
    (C 'PowerShell' 'gh run list --limit 3' $false)
    # 18. D97, замечания Аналитика и Контролёра: глобальные опции git между «git» и подкомандой
    (C 'PowerShell' 'git -p commit -m x' $true)
    (C 'PowerShell' 'git -P push origin x' $true)
    (C 'PowerShell' 'git --git-dir .git commit -m x' $true)
    (C 'PowerShell' 'git --git-dir=.git commit -m x' $true)
    (C 'PowerShell' 'git --work-tree d push origin x' $true)
    (C 'PowerShell' 'git --no-pager commit -m x' $true)
    (C 'PowerShell' 'git -c user.name="A B" commit -m x' $true)
    (C 'PowerShell' 'git -c user.name=''A B'' push origin x' $true)
    # путь к git.exe и имя git в кавычках
    (C 'PowerShell' '& "C:\Program Files\Git\cmd\git.exe" commit -m x' $true)
    (C 'PowerShell' '& ''C:\Program Files\Git\cmd\git.exe'' push origin x' $true)
    (C 'PowerShell' '"git" commit -m x' $true)
    # -t у ssh не прячет git push, даже если в строке есть gh или git tag
    (C 'PowerShell' 'gh pr view 1; ssh s -t "git push"' $true)
    (C 'PowerShell' 'git tag -l; ssh s -t "git push"' $true)
    # gh pr с флагом репозитория перед подкомандой
    (C 'PowerShell' 'gh pr -R o/r merge 1' $true)
    (C 'PowerShell' 'gh pr --repo o/r merge 1' $true)
    (C 'PowerShell' 'gh pr --repo=o/r create --fill' $true)
    # update-ref двигает ветку без коммита (в обход commit-tree)
    (C 'PowerShell' 'git update-ref refs/heads/x abc123' $true)
    (C 'PowerShell' 'git -C d update-ref -d refs/heads/x' $true)
    # gh api с мутирующим методом (слияние и правка через API)
    (C 'PowerShell' 'gh api -X POST repos/o/r/merges' $true)
    (C 'PowerShell' 'gh api --method PUT repos/o/r/pulls/1/merge' $true)
    (C 'PowerShell' 'gh api repos/o/r/pulls/1/merge -X PUT' $true)
    (C 'PowerShell' 'gh api -XDELETE repos/o/r/git/refs/heads/x' $true)
    (C 'PowerShell' 'gh api --method=PATCH repos/o/r/pulls/1' $true)
    # 18а. те же формы без запрещённой подкоманды проходят
    (C 'PowerShell' 'git -p status' $false)
    (C 'PowerShell' 'git --no-pager log -3' $false)
    (C 'PowerShell' 'git --no-pager show commit' $false)
    (C 'PowerShell' 'git --git-dir .git status' $false)
    (C 'PowerShell' 'git -C "C:\my path" diff --stat' $false)
    (C 'PowerShell' 'git -C path status' $false)
    (C 'PowerShell' 'git -c user.name="A B" status' $false)
    (C 'PowerShell' '& "C:\Program Files\Git\cmd\git.exe" status' $false)
    (C 'PowerShell' 'gh api repos/o/r/commits/main' $false)
    (C 'PowerShell' 'gh api -X GET repos/o/r/pulls' $false)
    (C 'PowerShell' 'gh pr view 1 --json state,closed' $false)
    (C 'PowerShell' 'gh pr diff 1' $false)
    (C 'PowerShell' 'gh pr view 1; ssh s -t "docker ps"' $false)
    (C 'PowerShell' 'git update-index --refresh' $false)
    (C 'PowerShell' 'git symbolic-ref HEAD' $false)
    (C 'PowerShell' 'git for-each-ref refs/heads' $false)
    (C 'PowerShell' 'git log --grep=stash' $false)
    # много опций -C подряд не должны вешать проверку (перебор вариантов разбора)
    (C 'PowerShell' ('git' + (' -C "a"' * 20) + ' status') $false)
    # 19. D101: документные шаги. commit — только голый «git commit -m», ветка docs/<имя>, в индексе только документы
    (C 'PowerShell' 'git commit -m "docs: итог"' $false 'docs/x' $docOk)
    (C 'PowerShell' "git commit -m @'`nтекст про git push --force`n'@" $false 'docs/x' $docOk)
    (C 'PowerShell' 'git commit -m "a" -m "b"' $false 'docs/x' $docOk)
    (C 'PowerShell' ('git commit -m "x"' + "`n" + '$LASTEXITCODE') $false 'docs/x' $docOk)
    (C 'PowerShell' 'git commit -m "x"' $false 'docs/y' @('docs/a.md'))
    (C 'PowerShell' 'git commit -m "x"' $false 'docs/x' @('STATE.md', 'WORK_PLAN.md', 'AUDIT.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('docs/a.md', 'apps/web/src/main.jsx'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('AGENTS.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('DECISIONS.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('CLAUDE.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('.claude/hooks/guard.ps1'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('docs/a.md.ps1'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('DOCS/a.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('docs/a.md', 'CLAUDE.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('docs/TECHNICAL_STANDARDS.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @('docs/a.md', 'docs/TREE_SPEC.md'))
    (C 'PowerShell' 'git push origin docs/x' $true 'docs/x' @() @('docs/TREE_SPEC.md'))
    (C 'PowerShell' 'git commit -m "x"' $true 'feat/x' $docOk)
    (C 'PowerShell' 'git commit -m "x"' $true 'main' $docOk)
    (C 'PowerShell' 'git commit -m "x"' $true 'DOCS/x' $docOk)
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/a/b' $docOk)
    (C 'PowerShell' 'git commit -m "x"' $true 'docs/x' @())
    (C 'PowerShell' 'git commit -a -m "x"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git commit -m "x" docs/a.md' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git commit --amend -m "x"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git commit --allow-empty -m "x"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git commit -F msg.txt' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git add docs/a.md; git commit -m "x"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git add apps/a.js && git commit -m "x"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git commit -m "x"; git push origin main' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git -C d commit -m "x"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'ssh s "git commit -m x"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git commit -m "$(git reset --hard)"' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git commit-tree abc -m x' $true 'docs/x' $docOk)
    (C 'PowerShell' 'git cherry-pick abc' $true 'docs/x' $docOk)
    # push — только «git push [-u] origin docs/<имя>», отличия ветки от origin/main — только документы
    (C 'PowerShell' 'git push origin docs/x' $false 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push -u origin docs/x' $false 'feat/y' @() @('docs/a.md', 'STATE.md'))
    (C 'PowerShell' ('git push -u origin docs/x' + "`n" + '$LASTEXITCODE') $false 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin docs/x' $true 'docs/x' @() @('docs/a.md', 'apps/a.js'))
    (C 'PowerShell' 'git push origin docs/x' $true 'docs/x' @() @('AGENTS.md'))
    (C 'PowerShell' 'git push origin docs/x' $true 'docs/x' @() @('.claude/hooks/guard.ps1'))
    (C 'PowerShell' 'git push origin docs/x' $true 'docs/x' @() @())
    (C 'PowerShell' 'git push origin docs/x:main' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin docs/x:docs/y' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin docs/x --tags' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push --force origin docs/x' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin +docs/x' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin DOCS/x' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin docs/a/b' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push upstream docs/x' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin HEAD' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'git push origin docs/x; git push origin main' $true 'docs/x' @() @('docs/a.md'))
    (C 'PowerShell' 'ssh s "git push origin docs/x"' $true 'docs/x' @() @('docs/a.md'))
    # gh pr create — только на ветке docs/<имя>, без -R/--repo/--head, base только main; gh pr merge закрыт всегда
    (C 'PowerShell' 'gh pr create --title "docs: итог" --body "текст"' $false 'docs/x')
    (C 'PowerShell' 'gh pr create --fill --draft' $false 'docs/x')
    (C 'PowerShell' 'gh pr create --title "t" --base main' $false 'docs/x')
    (C 'PowerShell' "gh pr create --title `"t`" --body @'`nтекст про `$(git push origin main)`n'@" $false 'docs/x')
    (C 'PowerShell' 'gh pr create --title "t" --body-file b.md' $true 'docs/x')
    (C 'PowerShell' 'gh pr create --title "t" --body-file .env' $true 'docs/x')
    (C 'PowerShell' ('gh pr create --title "t" --body @"' + "`n" + '$(git push origin main)' + "`n" + '"@') $true 'docs/x')
    (C 'PowerShell' ('git commit -m @"' + "`n" + '$(git push origin main)' + "`n" + '"@') $true 'docs/x' $docOk)
    (C 'PowerShell' ('git commit -m @"' + "`n" + 'текст `$env:X' + "`n" + '"@') $true 'docs/x' $docOk)
    (C 'PowerShell' ('git commit -m @"' + "`n" + 'обычный текст "в кавычках"' + "`n" + '"@') $false 'docs/x' $docOk)
    (C 'PowerShell' 'gh pr create --title "t"' $true 'feat/x')
    (C 'PowerShell' 'gh pr create --title "t"' $true 'main')
    (C 'PowerShell' 'gh pr create --title "t" -R o/r' $true 'docs/x')
    (C 'PowerShell' 'gh pr create --title "t" --repo o/r' $true 'docs/x')
    (C 'PowerShell' 'gh pr create --head feat/x --title "t"' $true 'docs/x')
    (C 'PowerShell' 'gh pr create -H feat/x' $true 'docs/x')
    (C 'PowerShell' 'gh pr create --base develop' $true 'docs/x')
    (C 'PowerShell' 'gh pr create --title "t"; gh pr merge 1' $true 'docs/x')
    (C 'PowerShell' 'gh pr merge 1' $true 'docs/x')
    (C 'PowerShell' 'gh pr merge 1 --merge' $true 'docs/x')
)

$extra = @(
    @{ N = 'Read .env'; Tool = 'Read'; In = [pscustomobject]@{ file_path = 'C:\GAMLB\.env' }; Block = $true },
    @{ N = 'Read .env.local'; Tool = 'Read'; In = [pscustomobject]@{ file_path = '/srv/app/.env.local' }; Block = $true },
    @{ N = 'Read .env.example'; Tool = 'Read'; In = [pscustomobject]@{ file_path = 'C:\GAMLB\.env.example' }; Block = $false },
    @{ N = 'Read AGENTS.md'; Tool = 'Read'; In = [pscustomobject]@{ file_path = 'C:\GAMLB\AGENTS.md' }; Block = $false },
    @{ N = 'Grep по .env'; Tool = 'Grep'; In = [pscustomobject]@{ path = 'C:\GAMLB\.env' }; Block = $true },
    @{ N = 'Grep по каталогу'; Tool = 'Grep'; In = [pscustomobject]@{ path = 'C:\GAMLB\apps' }; Block = $false },
    @{ N = 'Grep с glob на .env'; Tool = 'Grep'; In = [pscustomobject]@{ path = 'C:\GAMLB'; glob = '**/.env' }; Block = $true },
    @{ N = 'Grep с glob на .env.production'; Tool = 'Grep'; In = [pscustomobject]@{ path = 'C:\GAMLB'; glob = '**/.env.production' }; Block = $true },
    @{ N = 'Grep с glob на js'; Tool = 'Grep'; In = [pscustomobject]@{ path = 'C:\GAMLB'; glob = '*.js' }; Block = $false },
    @{ N = 'Grep с glob на .env.example'; Tool = 'Grep'; In = [pscustomobject]@{ path = 'C:\GAMLB'; glob = '**/.env.example' }; Block = $false },
    @{ N = 'Путь с кириллицей'; Tool = 'Read'; In = [pscustomobject]@{ file_path = 'C:\Данные\отчёт.txt' }; Block = $false },
    @{ N = 'MCP-терминал: запрещённая команда'; Tool = 'mcp__terminal__run_in_terminal'; In = [pscustomobject]@{ command = 'git reset --hard' }; Block = $true },
    @{ N = 'MCP-терминал: разрешённая команда'; Tool = 'mcp__terminal__run_in_terminal'; In = [pscustomobject]@{ command = 'git status' }; Block = $false },
    @{ N = 'Вызов без команды'; Tool = 'PowerShell'; In = [pscustomobject]@{ description = 'x' }; Block = $false }
)

$fail = 0
$total = 0
foreach ($case in $cases) {
    $total++
    $reason = Get-Violation $case.Tool ([pscustomobject]@{ command = $case.Cmd }) $case.Branch $case.Staged $case.PushDiff
    $blocked = [bool]$reason
    if ($blocked -ne $case.Block) {
        $fail++
        $want = if ($case.Block) { 'должна блокироваться' } else { 'должна проходить' }
        Write-Output "ОШИБКА: [$($case.Tool)] $($case.Cmd) -> $want, получено: $(if ($blocked) { $reason } else { 'прошла' })"
    }
}
foreach ($x in $extra) {
    $total++
    $blocked = [bool](Get-Violation $x.Tool $x.In 'feat/x')
    if ($blocked -ne $x.Block) {
        $fail++
        Write-Output "ОШИБКА: $($x.N) -> ожидалось блокировка=$($x.Block)"
    }
}

# D101: перечень документов (Test-DocFiles) — проходят документы; остальное, пустой список и сбой git — отказ.
$docFileCases = @(
    @{ N = 'docs/state/a.md'; F = @('docs/state/a.md'); Ok = $true },
    @{ N = 'путь с пробелом'; F = @('docs/x y.md'); Ok = $true },
    @{ N = 'кириллица'; F = @('docs/архив/отчёт.md'); Ok = $true },
    @{ N = 'три корневых документа'; F = @('STATE.md', 'WORK_PLAN.md', 'AUDIT.md'); Ok = $true },
    @{ N = 'docs/TECHNICAL_STANDARDS.md (нормативный)'; F = @('docs/TECHNICAL_STANDARDS.md'); Ok = $false },
    @{ N = 'docs/TREE_SPEC.md (нормативный)'; F = @('docs/TREE_SPEC.md'); Ok = $false },
    @{ N = 'документ и нормативный вместе'; F = @('docs/a.md', 'docs/TREE_SPEC.md'); Ok = $false },
    @{ N = 'docs/state/TREE_SPEC.md (не корневой, обычный документ)'; F = @('docs/state/TREE_SPEC.md'); Ok = $true },
    @{ N = 'docs/TREE_SPEC.md.md'; F = @('docs/TREE_SPEC.md.md'); Ok = $true },
    @{ N = 'docs/a.md.ps1'; F = @('docs/a.md.ps1'); Ok = $false },
    @{ N = 'DOCS/a.md (регистр)'; F = @('DOCS/a.md'); Ok = $false },
    @{ N = 'docs/a.MD (регистр)'; F = @('docs/a.MD'); Ok = $false },
    @{ N = 'doc/a.md'; F = @('doc/a.md'); Ok = $false },
    @{ N = 'docs/a.csv'; F = @('docs/a.csv'); Ok = $false },
    @{ N = 'AGENTS.md'; F = @('AGENTS.md'); Ok = $false },
    @{ N = 'DECISIONS.md'; F = @('DECISIONS.md'); Ok = $false },
    @{ N = 'CLAUDE.md'; F = @('CLAUDE.md'); Ok = $false },
    @{ N = '.claude/agents/x.md'; F = @('.claude/agents/x.md'); Ok = $false },
    @{ N = 'код'; F = @('apps/web/src/main.jsx'); Ok = $false },
    @{ N = 'sub/STATE.md'; F = @('sub/STATE.md'); Ok = $false },
    @{ N = 'state.md (регистр)'; F = @('state.md'); Ok = $false },
    @{ N = 'пустой список'; F = @(); Ok = $false },
    @{ N = 'сбой git ($null)'; F = $null; Ok = $false },
    @{ N = 'один документ и один код'; F = @('docs/a.md', 'apps/a.js'); Ok = $false }
)
foreach ($x in $docFileCases) {
    $total++
    $ok = ($null -eq (Test-DocFiles $x.F))
    if ($ok -ne $x.Ok) {
        $fail++
        Write-Output "ОШИБКА: перечень документов, $($x.N) -> ожидалось проход=$($x.Ok)"
    }
}

# Сквозная проверка настоящего процесса: stdin → код выхода (как вызывает среда).
function Invoke-Guard([string]$Json) {
    $psi = [System.Diagnostics.ProcessStartInfo]::new((Get-Process -Id $PID).Path)
    $psi.ArgumentList.Add('-NoProfile'); $psi.ArgumentList.Add('-File'); $psi.ArgumentList.Add("$PSScriptRoot/guard.ps1")
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardError = $true; $psi.RedirectStandardOutput = $true
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $p = [System.Diagnostics.Process]::Start($psi)
    $p.StandardInput.Write($Json); $p.StandardInput.Close()
    $err = $p.StandardError.ReadToEnd(); $null = $p.StandardOutput.ReadToEnd(); $p.WaitForExit()
    [pscustomobject]@{ Code = $p.ExitCode; Err = $err }
}

$e2e = @(
    @{ N = 'запрещённая команда → 2 и причина'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git reset --hard"}}'; Code = 2; Has = 'Надзор' },
    @{ N = 'разрешённая команда → 0'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git status"}}'; Code = 0; Has = $null },
    @{ N = 'Bash с git → 2'; J = '{"tool_name":"Bash","tool_input":{"command":"git status"}}'; Code = 2; Has = 'PowerShell' },
    @{ N = 'пустой вход → 2 (отказ при сбое)'; J = ''; Code = 2; Has = 'заблокирован' },
    @{ N = 'битый JSON → 2 (отказ при сбое)'; J = '{не json'; Code = 2; Has = 'заблокирован' },
    @{ N = 'битый JSON с секретом: значение в stderr не печатается'; J = '{"secret":"TOPSECRET123'; Code = 2; Has = 'заблокирован'; NotHas = 'TOPSECRET123' },
    @{ N = 'кириллица в запрещённой команде → 2'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git commit -m \"Отчёт\"; git reset --hard"}}'; Code = 2; Has = 'reset --hard' },
    @{ N = 'нет tool_name → 2'; J = '{"tool_input":{"command":"git status"}}'; Code = 2; Has = 'tool_name' },
    @{ N = 'Read .env → 2'; J = '{"tool_name":"Read","tool_input":{"file_path":"C:\\GAMLB\\.env"}}'; Code = 2; Has = '.env' },
    @{ N = 'git commit → 2 и ссылка на D97'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git commit -m x"}}'; Code = 2; Has = 'D97' },
    @{ N = 'git push → 2 и ссылка на D97'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git push origin docs/x"}}'; Code = 2; Has = 'D97' },
    @{ N = 'gh pr merge → 2'; J = '{"tool_name":"PowerShell","tool_input":{"command":"gh pr merge 1 --merge"}}'; Code = 2; Has = 'D97' },
    @{ N = 'git commit -a → 2 (D101 не разрешает форму)'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git commit -a -m x"}}'; Code = 2; Has = 'D97' },
    @{ N = 'git push origin main → 2'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git push origin main"}}'; Code = 2; Has = 'запрещён' },
    @{ N = 'git merge --ff-only → 0'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git merge --ff-only origin/main"}}'; Code = 0; Has = $null },
    @{ N = 'git -p commit → 2 и ссылка на D97'; J = '{"tool_name":"PowerShell","tool_input":{"command":"git -p commit -m x"}}'; Code = 2; Has = 'D97' },
    @{ N = 'gh api -X POST → 2 и ссылка на D97'; J = '{"tool_name":"PowerShell","tool_input":{"command":"gh api -X POST repos/o/r/merges"}}'; Code = 2; Has = 'D97' },
    @{ N = 'ssh -t со словом git push при gh в строке → 2'; J = '{"tool_name":"PowerShell","tool_input":{"command":"gh pr view 1; ssh s -t \"git push\""}}'; Code = 2; Has = 'D97' }
)
foreach ($t in $e2e) {
    $total++
    $r = Invoke-Guard $t.J
    $ok = ($r.Code -eq $t.Code) -and (-not $t.Has -or $r.Err -like "*$($t.Has)*") -and (-not $t.NotHas -or $r.Err -notlike "*$($t.NotHas)*")
    if (-not $ok) { $fail++; Write-Output "ОШИБКА (процесс): $($t.N): код $($r.Code), stderr: $($r.Err)" }
}

Write-Output "Проверок: $total, ошибок: $fail"
if ($fail -gt 0) { exit 1 }
exit 0
