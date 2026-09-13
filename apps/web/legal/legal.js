/**
 * Переключатель языка правовых страниц.
 *
 * Язык хранится в том же ключе localStorage, что и на остальном сайте
 * (`gamlb_lang`), поэтому выбор, сделанный на главной, действует и здесь,
 * и наоборот. Значение по умолчанию — немецкий: это язык первой загрузки.
 *
 * Скрипт намеренно не обращается к API: страницы обязаны открываться у того,
 * кто ещё не вошёл и войти пока не может.
 */

(function () {
  var STORAGE_KEY = 'gamlb_lang';
  var SUPPORTED = ['de', 'en', 'ru'];
  var DEFAULT_LANG = 'de';

  function readLang() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved && SUPPORTED.indexOf(saved) !== -1) return saved;
    } catch (e) {
      /* приватный режим может запрещать localStorage — тогда язык по умолчанию */
    }
    return DEFAULT_LANG;
  }

  function storeLang(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      /* не критично: выбор просто не переживёт перезагрузку */
    }
  }

  function apply(lang) {
    var blocks = document.querySelectorAll('[data-lang]');
    for (var i = 0; i < blocks.length; i += 1) {
      var block = blocks[i];
      var visible = block.getAttribute('data-lang') === lang;
      block.style.display = visible ? '' : 'none';
    }

    var buttons = document.querySelectorAll('.legal-langs button[data-set-lang]');
    for (var j = 0; j < buttons.length; j += 1) {
      var button = buttons[j];
      button.setAttribute('aria-pressed', String(button.getAttribute('data-set-lang') === lang));
    }

    document.documentElement.setAttribute('lang', lang);

    var title = document.querySelector('[data-title-' + lang + ']');
    if (title) {
      var value = title.getAttribute('data-title-' + lang);
      if (value) document.title = value;
    }
  }

  function init() {
    apply(readLang());

    var buttons = document.querySelectorAll('.legal-langs button[data-set-lang]');
    for (var i = 0; i < buttons.length; i += 1) {
      buttons[i].addEventListener('click', function (event) {
        var lang = event.currentTarget.getAttribute('data-set-lang');
        if (!lang || SUPPORTED.indexOf(lang) === -1) return;
        storeLang(lang);
        apply(lang);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
