import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  // Экран живёт по адресу /tree на том же домене, что и остальной сайт,
  // поэтому пути к файлам сборки должны начинаться с /tree/ — иначе браузер
  // будет искать их в корне и получит главную страницу вместо скрипта.
  base: '/tree/',
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  build: { outDir: 'dist' },
  // Кабинет ходит в тот же Express API, что и остальной сайт.
  server: { proxy: { '/api': 'http://localhost:3000' } }
});
