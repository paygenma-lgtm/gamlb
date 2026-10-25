  // Шапку строит общий компонент, поэтому её разметка больше не дублируется
  // между главной страницей и кабинетом. Монтируем сразу после контейнера:
  // остальные скрипты страницы ищут элементы по прежним идентификаторам,
  // и к моменту их запуска шапка уже в документе.
  window.gamlbHeader = window.GAMLB_HEADER.mount(document.getElementById('siteHeader'), {
    // currentLang объявлен ниже через let и в window не виден,
    // поэтому начальный язык берём из хранилища, а дальше — из события.
    lang: (function () {
      try { return localStorage.getItem('gamlb_lang') || 'de'; } catch (e) { return 'de'; }
    })(),
    menu: window.GAMLB_MENU
  });
