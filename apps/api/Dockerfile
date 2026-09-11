FROM node:20-alpine
# unzip/p7zip — распаковка загруженных сырых файлов ДНК (zip, rar).
# unrar лежит не во всех зеркалах Alpine, поэтому ставится необязательно:
# при его отсутствии rar распаковывается через 7z.
RUN apk add --no-cache unzip p7zip && (apk add --no-cache unrar || true)
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
# Ручной загрузчик исторического каталога. Автоматически не запускается,
# вызывается администратором командой docker compose run.
COPY scripts ./scripts
COPY .env.example ./.env.example
COPY data ./data
EXPOSE 3000
CMD ["node", "src/server.js"]
