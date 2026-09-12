// Сторож сессии. Один файл на оба фронтенда: гостевую страницу index.html
// и кабинет на React (app.html), как это уже сделано для меню и CSRF.
//
// Делает две вещи:
//
//   1. Автоматический выход по бездействию. Пока человек двигает мышью,
//      печатает, кликает, прокручивает или касается экрана, отсчёт
//      сбрасывается. Как только тишина длится дольше INACTIVITY_LOGOUT_SECONDS,
//      вызывается выход и страница уходит на форму входа.
//
//   2. Возврат страницы из кэша браузера. Кнопка «назад» после выхода
//      достаёт страницу из bfcache в том виде, в каком человек её оставил —
//      с именем, деревом и прочими данными на экране, без единого запроса
//      к серверу. Поэтому на событие pageshow с признаком persisted сессия
//      перепроверяется через /api/auth/me, и если её уже нет, страница
//      уходит на форму входа.
//
// Сторож включается только при наличии сессии: страницы входа и регистрации
// его не запускают, там выбрасывать некого. За включение отвечает вызывающая
// сторона — window.gamlbSessionGuard.start() после подтверждения сессии.

(function () {
  'use strict';

  // ── Настройки ──────────────────────────────────────────────────────────
  // Время бездействия до выхода. Значение можно переопределить, объявив
  // window.INACTIVITY_LOGOUT_SECONDS до подключения этого файла.
  // Было 60 секунд — минута без движения мышью выбрасывала на форму входа,
  // что для чтения документов и сверки дат неприемлемо. С 12.09.2026 — час.
  var INACTIVITY_LOGOUT_SECONDS = 3600;

  // Куда уходит человек после выхода: полноэкранная форма входа живёт
  // на главной странице.
  var LOGIN_URL = '/';

  var SESSION_URL = '/api/auth/me';
  var LOGOUT_URL = '/api/auth/logout';

  // Как часто сверяем время бездействия. Раз в секунду — незаметная нагрузка
  // и точность выхода в пределах секунды.
  var CHECK_INTERVAL_MS = 1000;

  var ACTIVITY_EVENTS = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];

  // Общий на все вкладки признак активности: человек, читающий страницу
  // в соседней вкладке, не должен быть выброшен из-за того, что эта вкладка
  // просто открыта и лежит без движения.
  var SHARED_ACTIVITY_KEY = 'gamlb_last_activity';
  // Писать в хранилище на каждое движение мыши незачем — не чаще раза в 2 с.
  var SHARED_WRITE_THROTTLE_MS = 2000;

  // ── Состояние ──────────────────────────────────────────────────────────
  var started = false;
  var leaving = false;
  var timerId = null;
  var lastActivity = 0;
  var lastSharedWrite = 0;

  function timeoutMs() {
    var configured = Number(window.INACTIVITY_LOGOUT_SECONDS);
    var seconds = configured > 0 ? configured : INACTIVITY_LOGOUT_SECONDS;
    return seconds * 1000;
  }

  function readSharedActivity() {
    try {
      var raw = window.localStorage.getItem(SHARED_ACTIVITY_KEY);
      var value = Number(raw);
      return value > 0 ? value : 0;
    } catch (error) {
      // Хранилище может быть недоступно (приватный режим, запрет кук) —
      // тогда сторож просто работает в пределах одной вкладки.
      return 0;
    }
  }

  function writeSharedActivity(now) {
    try {
      window.localStorage.setItem(SHARED_ACTIVITY_KEY, String(now));
    } catch (error) {
      // Не критично: см. комментарий выше.
    }
  }

  function onActivity() {
    var now = Date.now();
    lastActivity = now;
    if (now - lastSharedWrite >= SHARED_WRITE_THROTTLE_MS) {
      lastSharedWrite = now;
      writeSharedActivity(now);
    }
  }

  function idleSince() {
    var shared = readSharedActivity();
    return shared > lastActivity ? shared : lastActivity;
  }

  function goToLogin() {
    // replace, а не href: страница, с которой человека выбросило, не должна
    // остаться в истории — иначе «назад» вернёт его прямо на неё.
    window.location.replace(LOGIN_URL);
  }

  function disableGoogleAutoSelect() {
    try {
      if (window.google && window.google.accounts && window.google.accounts.id) {
        window.google.accounts.id.disableAutoSelect();
      }
    } catch (error) {
      // Библиотека Google может быть не загружена — это не мешает выходу.
    }
  }

  // Выход по бездействию: гасим сессию на сервере и уводим на форму входа.
  function logoutByInactivity() {
    if (leaving) return;
    leaving = true;
    stop();
    disableGoogleAutoSelect();

    // window.fetch обёрнут перехватчиком CSRF (csrf.js), поэтому заголовок
    // подставится сам. Ответа дожидаемся: он стирает куку сессии.
    var request;
    try {
      request = window.fetch(LOGOUT_URL, { method: 'POST', credentials: 'include' });
    } catch (error) {
      request = null;
    }

    if (request && typeof request.then === 'function') {
      request.then(goToLogin, goToLogin);
    } else {
      goToLogin();
    }
  }

  function check() {
    if (!started || leaving) return;
    if (Date.now() - idleSince() >= timeoutMs()) {
      logoutByInactivity();
    }
  }

  function addListeners() {
    for (var i = 0; i < ACTIVITY_EVENTS.length; i++) {
      window.addEventListener(ACTIVITY_EVENTS[i], onActivity, { passive: true });
    }
  }

  function removeListeners() {
    for (var i = 0; i < ACTIVITY_EVENTS.length; i++) {
      window.removeEventListener(ACTIVITY_EVENTS[i], onActivity, { passive: true });
    }
  }

  function start() {
    if (started) return;
    started = true;
    leaving = false;
    onActivity();
    addListeners();
    timerId = window.setInterval(check, CHECK_INTERVAL_MS);
  }

  function stop() {
    if (!started) return;
    started = false;
    removeListeners();
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  function isActive() {
    return started;
  }

  // Возврат страницы из кэша браузера. Обычная навигация вперёд/назад между
  // публичными страницами сюда не попадает: обработчик срабатывает только при
  // event.persisted и только если сторож был запущен, то есть сессия была.
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted || !started || leaving) return;

    // Пока страница лежала в кэше, таймер стоял — считаем это время
    // бездействием и продолжаем отсчёт с момента возврата, если сессия жива.
    window.fetch(SESSION_URL, { credentials: 'include' })
      .then(function (response) {
        if (response.ok) {
          onActivity();
          return;
        }
        leaving = true;
        stop();
        goToLogin();
      })
      .catch(function () {
        // Сервер недоступен — данные на экране всё равно могут быть чужими
        // и устаревшими, поэтому уводим на форму входа.
        leaving = true;
        stop();
        goToLogin();
      });
  });

  window.gamlbSessionGuard = {
    start: start,
    stop: stop,
    isActive: isActive
  };
})();
