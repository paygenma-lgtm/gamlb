// Обновление поискового индекса (план работ, п. 1.23).
//
// Поиск по сайту читает материализованное представление search_index — копию
// таблиц persons, person_names, events, places, trees. Само оно не меняется:
// его нужно обновлять функцией refresh_search_index() (refresh ... concurrently,
// работает с уникальным индексом из миграции 018 и не блокирует поиск).
//
// Когда обновлять. Людей, имена, события, места и видимость деревьев меняют
// десятки маршрутов (genealogy, timeline, treeTools, импорт GEDCOM, админка).
// Вместо правки в каждом — одно правило: после любого успешного изменяющего
// запроса к /api обновление ставится в очередь. Запросы, не касающиеся людей
// (форум, сообщения), тоже ставят его — это лишь лишнее перечитывание копии.
//
// Как часто. Импорт или серия правок дают много запросов подряд; обновление
// запускается не раньше чем через REFRESH_DELAY_MS после первого из них и
// забирает их все разом. Пока одно обновление идёт, следующее не начинается —
// изменения, пришедшие за это время, подберёт следующий запуск.
//
// Данные пользователей не меняются: обновление только перечитывает таблицы в
// копию для поиска.

import { getDb } from './db.js';

// 5 секунд: новые люди появляются в поиске почти сразу, а серия правок или
// импорт не перестраивают копию на каждый запрос.
const REFRESH_DELAY_MS = 5000;

const CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

let timer = null;
let running = false;
let requestedWhileRunning = false;

async function runRefresh() {
  timer = null;
  if (running) {
    requestedWhileRunning = true;
    return;
  }
  running = true;
  try {
    await getDb().query('select refresh_search_index()');
  } catch (error) {
    console.error('[search] не удалось обновить поисковый индекс:', error.message);
  } finally {
    running = false;
    if (requestedWhileRunning) {
      requestedWhileRunning = false;
      scheduleSearchRefresh();
    }
  }
}

export function scheduleSearchRefresh() {
  if (timer) return;
  timer = setTimeout(runRefresh, REFRESH_DELAY_MS);
  // Таймер не держит процесс: скрипты и тесты завершаются, не дожидаясь его.
  timer.unref?.();
}

// Подключается в server.js перед роутерами: app.use('/api', searchRefreshAfterChanges).
export function searchRefreshAfterChanges(req, res, next) {
  if (CHANGING_METHODS.has(req.method)) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300) scheduleSearchRefresh();
    });
  }
  next();
}

// При запуске api: индекс мог отстать, пока сервер был остановлен или пока
// функция обновления не работала (до миграции 018).
export function refreshSearchIndexOnStart() {
  scheduleSearchRefresh();
}
