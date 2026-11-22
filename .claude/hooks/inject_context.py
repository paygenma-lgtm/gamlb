import json
import os
import re
import sys

REPO_ROOT = os.path.normcase(os.path.abspath(r"C:\GAMLB-SERVER\GAMLB-master"))


def is_inside_repo(target_path: str) -> bool:
    if not target_path:
        return True
    abs_target = os.path.normcase(os.path.abspath(target_path))
    return abs_target == REPO_ROOT or abs_target.startswith(REPO_ROOT + os.sep)


def is_text_file(norm_path: str) -> bool:
    """Файлы с текстами для пользователей (ru/de/en): их после правки проверяет orfograf."""
    name = norm_path.rsplit("/", 1)[-1]
    return (
        name.endswith("texts.js")
        or "i18n" in name
        or name == "menu.js"
        or "/apps/web/legal/" in norm_path
    )


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        sys.exit(0)

    tool_name = payload.get("tool_name", "")
    tool_input = payload.get("tool_input") or {}
    reminders = []

    file_path = tool_input.get("file_path") or tool_input.get("path") or ""
    if file_path:
        if not is_inside_repo(file_path):
            sys.stderr.write(
                f"БЛОКИРОВКА ПО AGENTS.md: путь '{file_path}' выходит за пределы C:\\GAMLB-SERVER\\GAMLB-master.\n"
            )
            sys.exit(2)

        norm_path = file_path.replace("\\", "/").lower()

        if norm_path.endswith("index.html"):
            reminders.append(
                "ПРАВИЛО index.html: запрещено встраивать статические массивы данных; "
                "данные должны запрашиваться динамически с внешнего сервера/API."
            )

        if any(k in norm_path for k in ("/db/", "/database/", "migration", "schema", ".sql")):
            reminders.append(
                "КРИТИЧЕСКАЯ ЗАЩИТА БД (100k+ пользователей): запрещены деструктивные миграции, "
                "удаление или перезапись данных зарегистрированных пользователей и деревьев."
            )

        if any(k in norm_path for k in ("/tree/", "/dna/", "/search/", "/forum/")):
            reminders.append(
                "ИЗОЛЯЦИЯ МОДУЛЕЙ: изменения в одном модуле не должны ломать контракты соседних модулей. "
                "После правок обязательна проверка через Docker на http://localhost:8081/tree/."
            )

        if tool_name in ("Edit", "Write", "MultiEdit") and is_text_file(norm_path):
            reminders.append(
                "ТЕКСТЫ ДЛЯ ПОЛЬЗОВАТЕЛЕЙ: после этой правки запусти подагента orfograf "
                "(Agent, subagent_type=orfograf) на изменённый файл: он проверит орфографию и грамматику "
                "ru/de/en и сам исправит очевидные ошибки. Если ты и есть orfograf, повторно не запускай."
            )

    if tool_name == "Bash":
        cmd = tool_input.get("command", "")

        if re.search(r"\bgit\s+(checkout\s+-b|switch\s+-c|branch\s+(?!-[avrl]|--list|--show-current)\S+)", cmd):
            sys.stderr.write(
                "БЛОКИРОВКА ПО AGENTS.md: создание новых веток Git запрещено регламентом.\n"
            )
            sys.exit(2)

        if re.search(r"\b(DROP\s+(TABLE|DATABASE)|TRUNCATE\s+TABLE|DELETE\s+FROM\s+\w+\s*;)\b", cmd, re.IGNORECASE):
            sys.stderr.write(
                "БЛОКИРОВКА ПО AGENTS.md: обнаружена потенциально деструктивная SQL-команда для БД пользователей.\n"
            )
            sys.exit(2)

        if re.search(r"\b(git\s+push|gh\s+pr\s+create|deploy)\b", cmd, re.IGNORECASE):
            reminders.append(
                "РЕГЛАМЕНТ РЕЛИЗА (AGENTS.md): Push, PR и Deploy разрешены ТОЛЬКО после завершения всех правок, "
                "проверки контейнеров Docker на http://localhost:8081/tree/ и успешного прохождения всех тестов."
            )

    if reminders:
        output = {
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "additionalContext": "\n".join(reminders),
            }
        }
        print(json.dumps(output, ensure_ascii=False))

    sys.exit(0)


if __name__ == "__main__":
    main()
