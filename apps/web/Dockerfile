# Контекст сборки — корень репозитория (docker-compose: context: ., dockerfile: apps/web/Dockerfile).
# Зависимости ставятся по корневому package-lock.json командой npm ci; сборка
# идёт в /app/apps/web — так же, как локальный npm run build:web.
FROM node:24.23.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --workspace apps/web --no-audit --no-fund
COPY apps/web/vite.config.js apps/web/app.html apps/web/menu.js apps/web/csrf.js apps/web/session-guard.js ./apps/web/
COPY apps/web/src ./apps/web/src
RUN npm run build:web

# Экран древа — отдельное приложение на TypeScript со своими зависимостями
# (reactflow, react-query, zustand, zod). Оно собирается своим этапом и своим
# vite, а не подмешивается в сборку apps/web: сводить два набора зависимостей
# в один пакет ради общей сборки незачем, а контейнер и nginx остаются одни.
FROM node:24.23.0-alpine AS build-tree
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web-tree/package.json ./apps/web-tree/package.json
RUN npm ci --workspace apps/web-tree --no-audit --no-fund
COPY apps/web-tree ./apps/web-tree
RUN npm --workspace apps/web-tree run build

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
# Собранный экран древа отдаётся по адресу /tree.
COPY --from=build-tree /app/apps/web-tree/dist /usr/share/nginx/html/tree
COPY apps/web/legal /usr/share/nginx/html/legal
COPY apps/web/assets /usr/share/nginx/html/assets
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
