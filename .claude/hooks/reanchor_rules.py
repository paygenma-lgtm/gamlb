import json
import os
import sys

AGENTS_PATH = r"C:\GAMLB-SERVER\GAMLB-master\AGENTS.md"


def main() -> None:
    try:
        _ = json.load(sys.stdin)
    except Exception:
        pass

    core_rules = (
        "ОБЯЗАТЕЛЬНЫЕ ИНВАРИАНТЫ ПРОЕКТА (после сжатия контекста):\n"
        "1. Рабочая директория строго C:\\GAMLB-SERVER\\GAMLB-master. Не создавай новые папки и не выходи за границы репозитория.\n"
        "2. Защита данных (100 000+ пользователей): запрещены деструктивные миграции и любые действия, способные удалить/повредить данные пользователей и деревьев.\n"
        "3. Изоляция модулей (дерево, ДНК, поиск, форум, БД) и легкий index.html без встроенной статики.\n"
        "4. После правок обязательны сборка/проверка через Docker на http://localhost:8081/tree/ и прогон тестов.\n"
        "5. Пуш (git push), ПР и Деплой выполняются строго ПОСЛЕ всех правок и успешных тестов."
    )

    if os.path.isfile(AGENTS_PATH):
        try:
            with open(AGENTS_PATH, "r", encoding="utf-8") as f:
                agents_text = f.read().strip()
            core_rules = f"{core_rules}\n\nАктуальный AGENTS.md:\n{agents_text}"
        except Exception:
            pass

    output = {
        "hookSpecificOutput": {
            "hookEventName": "PreCompact",
            "additionalContext": core_rules,
        }
    }
    print(json.dumps(output, ensure_ascii=False))
    sys.exit(0)


if __name__ == "__main__":
    main()
