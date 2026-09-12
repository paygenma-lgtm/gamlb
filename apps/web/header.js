/**
 * Единая верхняя шапка GAMLB.
 *
 * Файл подключают обе страницы: статическая index.html и кабинет (app.html).
 * Разметка строится здесь один раз, поэтому логотип, разделы, языки,
 * колокольчик и профиль перестают расходиться между страницами — раньше они
 * были написаны дважды, на обычном HTML и на React.
 *
 * Компонент намеренно не использует фреймворк: React монтирует его через
 * пустой узел и useEffect, обычная страница — прямым вызовом. Внутрь он не
 * знает ни про apiFetch, ни про роутер: всё, что зависит от страницы,
 * приходит колбэками в options.
 *
 * Величины оформления берутся из assets/header.css.
 */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  /** Иконка из набора путей. Возвращает готовый элемент svg. */
  function icon(paths, size) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    paths.forEach(function (spec) {
      var node = document.createElementNS(SVG_NS, spec.tag);
      Object.keys(spec.attrs).forEach(function (name) {
        node.setAttribute(name, spec.attrs[name]);
      });
      svg.appendChild(node);
    });
    return svg;
  }

  var ICONS = {
    messages: [{ tag: 'path', attrs: { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' } }],
    profile: [
      { tag: 'path', attrs: { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' } },
      { tag: 'circle', attrs: { cx: '12', cy: '7', r: '4' } }
    ],
    privacy: [
      { tag: 'rect', attrs: { x: '3', y: '11', width: '18', height: '11', rx: '2' } },
      { tag: 'path', attrs: { d: 'M7 11V7a5 5 0 0 1 10 0v4' } }
    ],
    bell: [
      { tag: 'path', attrs: { d: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9' } },
      { tag: 'path', attrs: { d: 'M13.73 21a2 2 0 0 1-3.46 0' } }
    ],
    admin: [
      { tag: 'rect', attrs: { x: '3', y: '3', width: '18', height: '18', rx: '2' } },
      { tag: 'line', attrs: { x1: '3', y1: '9', x2: '21', y2: '9' } },
      { tag: 'line', attrs: { x1: '9', y1: '21', x2: '9', y2: '9' } }
    ],
    access: [
      { tag: 'circle', attrs: { cx: '18', cy: '5', r: '3' } },
      { tag: 'circle', attrs: { cx: '6', cy: '12', r: '3' } },
      { tag: 'circle', attrs: { cx: '18', cy: '19', r: '3' } },
      { tag: 'line', attrs: { x1: '8.6', y1: '13.5', x2: '15.4', y2: '17.5' } },
      { tag: 'line', attrs: { x1: '15.4', y1: '6.5', x2: '8.6', y2: '10.5' } }
    ],
    activity: [{ tag: 'polyline', attrs: { points: '22 12 18 12 15 21 9 3 6 12 2 12' } }],
    logout: [
      { tag: 'path', attrs: { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' } },
      { tag: 'polyline', attrs: { points: '16 17 21 12 16 7' } },
      { tag: 'line', attrs: { x1: '21', y1: '12', x2: '9', y2: '12' } }
    ]
  };

  /**
   * Состав меню профиля. Совпадает с тем, что было на обеих страницах;
   * теперь список один, и синхронизировать его вручную больше не нужно.
   */
  var PROFILE_SECTIONS = [
    {
      titleKey: 'dd-sec-settings',
      titleText: 'Настройки и профиль',
      items: [
        { id: 'profile', iconName: 'profile', key: 'dd-i-profile', text: 'Личные данные', descKey: 'dd-i-profile-desc', desc: 'Имя, контакты, подписка' },
        { id: 'privacy', iconName: 'privacy', key: 'dd-i-privacy', text: 'Приватность', descKey: 'dd-i-privacy-desc', desc: 'Видимость родственников' },
        // Пункт виден только роли admin (решение владельца 12.09.2026): вход в
        // панель — из меню под аватаром, а не через отдельный экран с кнопкой
        // Google. Роль приходит из /api/auth/me. Пока сервер пускает в /api/admin
        // только admin; когда у moderator/support/content появятся права
        // (план 4.1), список ролей здесь расширяется.
        { id: 'admin', href: '/admin', roles: ['admin'], iconName: 'admin', key: 'dd-i-admin', text: 'Администрирование', descKey: 'dd-i-admin-desc', desc: 'Пользователи, деревья, модерация' }
        // «Уведомления» убраны 12.09.2026: за пунктом стояла заглушка «Скоро».
        // Замысел — уведомления о приглашениях в просмотр дерева — входит
        // в задачу «Доступ к древу» (план, 5.14); пункт вернётся вместе с ней.
      ]
    },
    {
      titleKey: 'dd-sec-collab',
      titleText: 'Совместная работа',
      items: [
        { id: 'messages', iconName: 'messages', key: 'dd-i-messages', text: 'Сообщения', descKey: 'dd-i-messages-desc', desc: 'Чат с исследователями' },
        { id: 'access', iconName: 'access', key: 'dd-i-access', text: 'Доступ к древу', descKey: 'dd-i-access-desc', desc: 'Приглашение родственников' },
        { id: 'activity', iconName: 'activity', key: 'dd-i-activity', text: 'Лента обновлений', descKey: 'dd-i-activity-desc', desc: 'История изменений' }
      ]
    }
  ];

  var LANGS = ['de', 'en', 'ru'];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** Инициалы для запасного аватара, когда фотографии нет. */
  // Единая отрисовка аватара для гостевой страницы и кабинета. Раньше фотографию
  // подставлял только код входа в index.html, поэтому в кабинете она пропадала
  // и оставались инициалы.
  //
  // Узлы строятся через createElement, а не через innerHTML: имя и адрес фото
  // приходят с сервера, прямая подстановка в HTML была бы уязвима к XSS.
  //
  // Инициалы остаются запасным вариантом: фото не загружено, скрыто настройкой
  // приватности или картинка не открылась.
  function renderAvatar(node, user) {
    var name = (user && (user.name || user.email)) || '';
    var url = user && user.avatar;
    node.textContent = '';
    if (!url) {
      node.textContent = initialsOf(name);
      return;
    }
    var img = document.createElement('img');
    img.src = url;
    img.alt = name;
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:50%';
    img.addEventListener('error', function () {
      node.textContent = initialsOf(name);
    });
    node.appendChild(img);
  }

  function initialsOf(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '—';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function mount(container, options) {
    if (!container) throw new Error('GAMLB_HEADER.mount: не передан контейнер');

    var opts = options || {};
    var menu = opts.menu || window.GAMLB_MENU || [];
    var translate = typeof opts.translate === 'function' ? opts.translate : null;
    var state = {
      lang: opts.lang || window.currentLang || document.documentElement.lang || 'de',
      user: opts.user || null,
      unreadCount: opts.unreadCount || 0,
      activeSection: opts.activeSection || null
    };

    // Подпись пункта: собственный перевод компонента отсутствует намеренно,
    // строки берутся из словаря страницы либо из menu.js.
    function label(entry) {
      if (entry.labels) return entry.labels[state.lang] || entry.labels.ru || entry.id;
      if (translate && entry.key) return translate(entry.key);
      return entry.text || entry.id;
    }

    function text(key, fallback) {
      if (translate) {
        var value = translate(key);
        if (value && value !== key) return value;
      }
      return fallback;
    }

    container.innerHTML = '';
    container.classList.add('site-header');
    // Пока ответ /auth/me не пришёл, состояние входа неизвестно. Без этого
    // на каждой загрузке успевали отрисоваться кнопки «Вход» и «Регистрация»,
    // а затем смениться профилем — заметное моргание в шапке.
    // Подсказка из прошлой сессии позволяет не ждать ответа тем, кто уже
    // входил: кнопки для них не показываются с самого начала.
    var hadSession = false;
    try { hadSession = localStorage.getItem('gamlb_had_session') === '1'; } catch (e) { hadSession = false; }
    container.classList.add(hadSession ? 'auth-known-user' : 'auth-pending');

    var bar = el('div', 'nav-top');
    container.appendChild(bar);

    /* ── Логотип ── */
    var logo = el('a', 'logo');
    logo.href = '/';
    var logoImg = el('img');
    logoImg.src = '/assets/brand/gamlb-mark.svg';
    logoImg.alt = '';
    logoImg.addEventListener('error', function () { logoImg.style.display = 'none'; });
    logo.appendChild(logoImg);
    logo.appendChild(document.createTextNode('GAMLB'));
    // Если пользователь уже на главной, перезагружать её незачем: страница
    // весит немало, и повторная загрузка выглядит подвисанием.
    logo.addEventListener('click', function (e) {
      if (window.location.pathname !== '/') return;
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    bar.appendChild(logo);

    /* ── Разделы ── */
    var list = el('ul', 'nav-links');
    list.id = 'navLinks';
    // Разделы стоят по центру между логотипом и правым блоком (решение 12.09).
    list.style.margin = '0 auto';
    bar.appendChild(list);

    var dropdowns = [];
    var openItem = null;

    function closeMenu() {
      if (!openItem) return;
      openItem.link.classList.remove('open');
      openItem.link.setAttribute('aria-expanded', 'false');
      openItem.drop.classList.remove('open');
      openItem.drop.hidden = true;
      openItem = null;
    }

    function openMenu(entry) {
      if (openItem === entry) return;
      closeMenu();
      entry.link.classList.add('open');
      entry.link.setAttribute('aria-expanded', 'true');
      entry.drop.hidden = false;
      entry.drop.classList.add('open');
      openItem = entry;
    }

    menu.forEach(function (section) {
      var li = el('li');
      var link = el('a');
      link.href = section.href || '#';
      link.appendChild(document.createTextNode(label(section)));
      link.dataset.menuSection = section.id;

      var items = section.items || [];
      var entry = null;

      if (items.length) {
        li.className = 'has-dropdown';

        var caret = el('span', 'nav-caret', '▾');
        caret.setAttribute('aria-hidden', 'true');
        link.appendChild(caret);

        var drop = el('div', 'nav-drop');
        drop.id = 'nav-drop-' + section.id;
        drop.setAttribute('role', 'menu');
        drop.hidden = true;

        items.forEach(function (item) {
          var itemLink = el('a', null, label(item));
          itemLink.href = item.href || ('/app?section=' + item.id);
          itemLink.setAttribute('role', 'menuitem');
          itemLink.dataset.sectionId = item.id;
          if (item.id === state.activeSection) itemLink.classList.add('current');
          itemLink.addEventListener('click', function (e) {
            closeMenu();
            // Переход выполняет сама ссылка, если страница не перехватила его.
            if (typeof opts.onNavigate === 'function' && !item.href) {
              e.preventDefault();
              opts.onNavigate(item.id);
            }
          });
          drop.appendChild(itemLink);
        });

        link.setAttribute('aria-haspopup', 'true');
        link.setAttribute('aria-expanded', 'false');
        link.setAttribute('aria-controls', drop.id);

        entry = { li: li, link: link, drop: drop, section: section };
        dropdowns.push(entry);

        link.addEventListener('click', function (e) {
          e.preventDefault();
          if (openItem === entry) closeMenu(); else openMenu(entry);
        });
        link.addEventListener('keydown', function (e) {
          if (e.key !== 'ArrowDown') return;
          e.preventDefault();
          openMenu(entry);
          var first = drop.querySelector('a');
          if (first) first.focus();
        });
        // Наведение — дополнительное удобство: переключает уже открытое меню.
        li.addEventListener('mouseenter', function () { if (openItem) openMenu(entry); });

        li.appendChild(link);
        li.appendChild(drop);
      } else {
        li.appendChild(link);
      }

      list.appendChild(li);
    });

    /* ── Правая часть ── */
    var right = el('div', 'nav-top-right');
    bar.appendChild(right);

    // Колокольчик сообщений. Панель наполняет страница: у главной и кабинета
    // разные источники писем.
    var msgWrap = el('div', 'nav-popover-wrap');
    var msgBtn = el('button', 'nav-icon-btn');
    msgBtn.type = 'button';
    msgBtn.id = 'navMessagesBtn';
    msgBtn.title = text('dd-i-messages', 'Сообщения');
    msgBtn.setAttribute('data-i18n-title', 'dd-i-messages');
    msgBtn.appendChild(icon(ICONS.messages, 18));
    var badge = el('span', 'nav-badge', '0');
    badge.id = 'navMessagesBadge';
    badge.hidden = true;
    msgBtn.appendChild(badge);
    msgWrap.appendChild(msgBtn);

    var msgPanel = el('div', 'nav-popover');
    msgPanel.id = 'navMessagesPanel';
    msgPanel.hidden = true;
    var msgTitle = el('div', 'nav-popover-title', text('dd-i-messages', 'Сообщения'));
    msgTitle.setAttribute('data-i18n', 'dd-i-messages');
    msgPanel.appendChild(msgTitle);
    var msgList = el('div', 'nav-msg-list');
    msgList.id = 'navMessagesList';
    msgPanel.appendChild(msgList);
    msgWrap.appendChild(msgPanel);
    right.appendChild(msgWrap);

    if (typeof opts.onOpenMessages === 'function') {
      msgBtn.addEventListener('click', function () { opts.onOpenMessages(); });
    }

    // Языки.
    var langWrap = el('div', 'lang-switcher');
    var langButtons = {};
    LANGS.forEach(function (code) {
      var btn = el('button', 'lang-btn', code.toUpperCase());
      btn.type = 'button';
      if (code === state.lang) btn.classList.add('active');
      btn.addEventListener('click', function () {
        if (typeof opts.onLangChange === 'function') opts.onLangChange(code);
        else if (typeof window.setLang === 'function') window.setLang(code);
      });
      langButtons[code] = btn;
      langWrap.appendChild(btn);
    });
    right.appendChild(langWrap);

    // Профиль.
    // Профиль: только кружок с инициалами, без имени и без меню (решение
    // владельца 12.09.2026). Кружок — индикатор «вошёл», по нему ничего не
    // открывается.
    var profile = el('div', 'user-profile');
    profile.id = 'userProfile';
    var avatar = el('div', 'user-avatar', '');
    avatar.id = 'userAvatar';
    renderAvatar(avatar, state.user);
    profile.appendChild(avatar);

    // «Кабинет» — кнопка справа от инициалов; под ней тот список разделов,
    // что раньше висел под аватаром.
    var cabinet = el('div', 'user-cabinet');
    cabinet.id = 'userCabinet';
    var cabinetBtn = el('button', 'user-cabinet-btn');
    cabinetBtn.type = 'button';
    cabinetBtn.setAttribute('aria-haspopup', 'true');
    cabinetBtn.setAttribute('aria-expanded', 'false');
    var cabinetLabel = el('span', null, text('nav-cabinet', 'Кабинет'));
    cabinetLabel.setAttribute('data-i18n', 'nav-cabinet');
    cabinetBtn.appendChild(cabinetLabel);
    var cabinetCaret = el('span', 'nav-caret', '▾');
    cabinetCaret.setAttribute('aria-hidden', 'true');
    cabinetBtn.appendChild(cabinetCaret);
    cabinet.appendChild(cabinetBtn);

    var userDrop = el('div', 'user-dropdown');
    // Разделы меню профиля строятся функцией, а не один раз при монтировании:
    // кабинет монтирует шапку до ответа /api/auth/me, и пункты, зависящие от
    // роли (например «Администрирование»), при первом построении не знают
    // пользователя. update({ user }) перестраивает их заново.
    var sections = el('div', 'user-dropdown-sections');
    function renderProfileSections() {
      sections.innerHTML = '';
      PROFILE_SECTIONS.forEach(function (section) {
        var block = el('div', 'dropdown-section');
        var title = el('div', 'dropdown-section-title', text(section.titleKey, section.titleText));
        title.setAttribute('data-i18n', section.titleKey);
        block.appendChild(title);

        section.items.forEach(function (item) {
          // Пункты с ограничением по роли не рисуются вовсе, если роль не подходит:
          // отобрать права — и пункт исчезает при следующей загрузке страницы.
          if (item.roles && !(state.user && item.roles.indexOf(state.user.role) !== -1)) return;
          var row = el('a', 'dropdown-item');
          row.href = item.href || ('/app?section=' + item.id);
          var itemIcon = icon(ICONS[item.iconName], 16);
          itemIcon.setAttribute('class', 'dropdown-item-icon');
          row.appendChild(itemIcon);

          var wrap = el('span', 'dropdown-item-text');
          var strong = el('strong', null, text(item.key, item.text));
          strong.setAttribute('data-i18n', item.key);
          var small = el('small', null, text(item.descKey, item.desc));
          small.setAttribute('data-i18n', item.descKey);
          wrap.appendChild(strong);
          wrap.appendChild(small);
          row.appendChild(wrap);

          row.addEventListener('click', function (e) {
            // Пункт с собственным адресом (например /admin) — это переход на
            // другую страницу, его не перехватываем.
            if (item.href) return;
            if (typeof opts.onNavigate === 'function') {
              e.preventDefault();
              opts.onNavigate(item.id);
            }
          });
          block.appendChild(row);
        });

        sections.appendChild(block);
      });
    }
    renderProfileSections();
    userDrop.appendChild(sections);

    var logout = el('a', 'logout');
    logout.href = '#';
    logout.appendChild(icon(ICONS.logout, 15));
    var logoutText = el('span', null, text('profile-logout', 'Abmelden'));
    logoutText.setAttribute('data-i18n', 'profile-logout');
    logout.appendChild(logoutText);
    logout.addEventListener('click', function (e) {
      e.preventDefault();
      if (typeof opts.onLogout === 'function') opts.onLogout();
      else if (typeof window.logoutUser === 'function') window.logoutUser();
    });
    userDrop.appendChild(logout);
    cabinet.appendChild(userDrop);
    right.appendChild(profile);
    right.appendChild(cabinet);

    // Список открывается кликом по кнопке и закрывается кликом вне, по Esc
    // или при выборе пункта — как выпадающие разделы слева.
    function setCabinetOpen(open) {
      cabinet.classList.toggle('open', open);
      cabinetBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    cabinetBtn.addEventListener('click', function () {
      setCabinetOpen(!cabinet.classList.contains('open'));
    });
    userDrop.addEventListener('click', function (e) {
      if (e.target.closest('a')) setCabinetOpen(false);
    });

    // Кнопки входа: нужны только незалогиненному посетителю главной.
    var loginBtn = null;
    var registerBtn = null;
    if (opts.showAuthButtons !== false) {
      loginBtn = el('button', 'btn-login', text('nav-login', 'Anmelden'));
      loginBtn.id = 'btnLogin';
      loginBtn.setAttribute('data-i18n', 'nav-login');
      loginBtn.addEventListener('click', function () {
        if (typeof window.openModal === 'function') window.openModal('login');
      });
      registerBtn = el('button', 'btn-register', text('nav-register', 'Registrieren'));
      registerBtn.id = 'btnRegister';
      registerBtn.setAttribute('data-i18n', 'nav-register');
      registerBtn.addEventListener('click', function () {
        if (typeof window.openModal === 'function') window.openModal('register');
      });
      right.appendChild(loginBtn);
      right.appendChild(registerBtn);
    }

    /* ── Общее поведение ── */
    function onDocumentKeyDown(e) {
      if (e.key !== 'Escape') return;
      closeMenu();
      setCabinetOpen(false);
    }
    function onDocumentPointerDown(e) {
      if (openItem && !openItem.li.contains(e.target)) closeMenu();
      if (!cabinet.contains(e.target)) setCabinetOpen(false);
    }
    document.addEventListener('keydown', onDocumentKeyDown);
    document.addEventListener('mousedown', onDocumentPointerDown);

    function applyLabels() {
      dropdowns.forEach(function (entry) {
        var caret = entry.link.querySelector('.nav-caret');
        entry.link.textContent = label(entry.section);
        if (caret) entry.link.appendChild(caret);
        var links = entry.drop.querySelectorAll('a');
        (entry.section.items || []).forEach(function (item, index) {
          if (links[index]) links[index].textContent = label(item);
        });
      });
      list.querySelectorAll('li:not(.has-dropdown) > a').forEach(function (link) {
        var section = menu.find(function (s) { return s.id === link.dataset.menuSection; });
        if (section) link.textContent = label(section);
      });
      cabinetLabel.textContent = text('nav-cabinet', 'Кабинет');
    }

    function update(next) {
      var patch = next || {};
      if (patch.lang && patch.lang !== state.lang) {
        state.lang = patch.lang;
        LANGS.forEach(function (code) {
          langButtons[code].classList.toggle('active', code === state.lang);
        });
        applyLabels();
      }
      if ('user' in patch) {
        state.user = patch.user;
        container.classList.remove('auth-pending', 'auth-known-user');
        try {
          if (state.user) localStorage.setItem('gamlb_had_session', '1');
          else localStorage.removeItem('gamlb_had_session');
        } catch (e) { /* приватный режим — подсказка просто не сохранится */ }
        renderAvatar(avatar, state.user);
        renderProfileSections();
        profile.classList.toggle('visible', Boolean(state.user));
        cabinet.classList.toggle('visible', Boolean(state.user));
        if (!state.user) setCabinetOpen(false);
        if (loginBtn) loginBtn.style.display = state.user ? 'none' : '';
        if (registerBtn) registerBtn.style.display = state.user ? 'none' : '';
      }
      if ('unreadCount' in patch) {
        state.unreadCount = patch.unreadCount || 0;
        badge.textContent = String(state.unreadCount);
        badge.hidden = state.unreadCount <= 0;
      }
      if ('activeSection' in patch) {
        state.activeSection = patch.activeSection;
        dropdowns.forEach(function (entry) {
          var hasActive = false;
          entry.drop.querySelectorAll('a').forEach(function (link) {
            var isCurrent = link.dataset.sectionId === state.activeSection;
            link.classList.toggle('current', isCurrent);
            if (isCurrent) hasActive = true;
          });
          entry.link.classList.toggle('current', hasActive);
        });
      }
    }

    function destroy() {
      document.removeEventListener('keydown', onDocumentKeyDown);
      document.removeEventListener('mousedown', onDocumentPointerDown);
      container.innerHTML = '';
    }

    // Смена языка на главной странице приходит событием. Читаем detail:
    // на этой странице язык объявлен как `let currentLang`, а такая
    // переменная в window не попадает, и window.currentLang там undefined.
    function onLangEvent(e) {
      var next = (e && e.detail) || window.currentLang || document.documentElement.lang;
      if (next) update({ lang: next });
    }
    window.addEventListener('gamlb:langchange', onLangEvent);

    function syncHeight() {
      var height = Math.ceil(container.getBoundingClientRect().height);
      if (height <= 0) return;
      var current = parseInt(
        getComputedStyle(document.documentElement).getPropertyValue('--nav-h'), 10
      );
      if (current === height) return;
      document.documentElement.style.setProperty('--nav-h', height + 'px');
    }
    window.addEventListener('resize', syncHeight);
    window.addEventListener('load', syncHeight);
    syncHeight();

    // Начальное применение состояния. Ключ user включаем, только если
    // страница его действительно передала: иначе пометка ожидания снималась
    // бы сразу, и кнопки входа успевали бы мелькнуть.
    var initial = { unreadCount: state.unreadCount, activeSection: state.activeSection };
    if (opts.user !== undefined) initial.user = opts.user;
    update(initial);

    return {
      element: container,
      update: update,
      close: closeMenu,
      destroy: function () {
        window.removeEventListener('gamlb:langchange', onLangEvent);
        window.removeEventListener('resize', syncHeight);
        window.removeEventListener('load', syncHeight);
        destroy();
      }
    };
  }

  window.GAMLB_HEADER = { mount: mount };
})();
