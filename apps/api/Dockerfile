# Контекст сборки — корень репозитория (docker-compose: context: ., dockerfile: apps/api/Dockerfile).
# Зависимости ставятся по корневому package-lock.json командой npm ci: в образ
# попадают ровно те версии, что зафиксированы в git. Раскладка внутри образа
# прежняя: /app/src, /app/scripts, /app/data, /app/node_modules.
FROM node:26.14.0-alpine
# unzip/p7zip — распаковка загруженных сырых файлов ДНК (zip, rar).
# unrar лежит не во всех зеркалах Alpine, поэтому ставится необязательно:
# при его отсутствии rar распаковывается через 7z.
RUN apk add --no-cache unzip p7zip && (apk add --no-cache unrar || true)
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
RUN npm ci --omit=dev --workspace apps/api --no-audit --no-fund
# После установки в /app должен лежать package.json самого API ("type": "module"),
# иначе node считает src/*.js за CommonJS. Корневой нужен только для npm ci.
COPY apps/api/package.json ./package.json
COPY apps/api/src ./src
# Ручной загрузчик исторического каталога. Автоматически не запускается,
# вызывается администратором командой docker compose run.
COPY apps/api/scripts ./scripts
COPY apps/api/.env.example ./.env.example
COPY apps/api/data ./data
# Процесс идёт от пользователя node (uid/gid 1000 в образе node), не от root.
# Писать ему нужно в двух местах: в каталог загрузок (на сервере это том, его
# владельца меняют отдельной командой, см. ops/README.md) и в /app/data — туда
# кладётся файл жалоб (ADMIN_REPORTS_FILE по умолчанию ./data/moderation-reports.json).
# Права меняются только у самих каталогов, не рекурсивно: код и миграции в /app
# остаются принадлежать root и доступны только на чтение.
RUN mkdir -p /app/data/uploads && chown node:node /app/data /app/data/uploads
USER node
EXPOSE 3000
# Проверка состояния для `docker ps` и сторожа: отвечает ли сам процесс на
# /api/health (маршрут без входа и без обращения к базе). wget есть в
# базовом образе. Порт берётся из PORT, как у сервера.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1
CMD ["node", "src/server.js"]
