# Контекст сборки — корень репозитория (docker-compose: context: ., dockerfile: apps/web/Dockerfile).
# Зависимости ставятся по корневому package-lock.json командой npm ci; сборка
# идёт в /app/apps/web — так же, как локальный npm run build:web.
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --workspace apps/web --no-audit --no-fund
COPY apps/web/vite.config.js apps/web/app.html apps/web/menu.js apps/web/csrf.js apps/web/session-guard.js ./apps/web/
COPY apps/web/src ./apps/web/src
RUN npm run build:web

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/index.html /usr/share/nginx/html/index.html
# Общий файл меню читают обе страницы, поэтому он лежит в корне сайта.
COPY apps/web/menu.js /usr/share/nginx/html/menu.js
COPY apps/web/header.js /usr/share/nginx/html/header.js
COPY apps/web/csrf.js /usr/share/nginx/html/csrf.js
# Сторож сессии читают обе страницы — как menu.js и csrf.js.
COPY apps/web/session-guard.js /usr/share/nginx/html/session-guard.js
# Правовые страницы (Impressum, Datenschutz, Nutzungsbedingungen, Kontakt) —
# статические файлы: их открывает человек, который ещё не вошёл, поэтому они
# не проходят через сборку и не зависят от сессии.
COPY apps/web/legal /usr/share/nginx/html/legal
COPY apps/web/assets /usr/share/nginx/html/assets
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
