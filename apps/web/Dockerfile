FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
COPY vite.config.js ./
RUN npm install --no-audit --no-fund
COPY app.html ./
COPY menu.js ./
COPY csrf.js ./
COPY session-guard.js ./
COPY src ./src
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY index.html /usr/share/nginx/html/index.html
# Общий файл меню читают обе страницы, поэтому он лежит в корне сайта.
COPY menu.js /usr/share/nginx/html/menu.js
COPY header.js /usr/share/nginx/html/header.js
COPY csrf.js /usr/share/nginx/html/csrf.js
# Сторож сессии читают обе страницы — как menu.js и csrf.js.
COPY session-guard.js /usr/share/nginx/html/session-guard.js
COPY assets /usr/share/nginx/html/assets
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
