import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { QueryProvider } from './app/providers/QueryProvider';
import { ErrorBoundary } from './shared/ui/ErrorBoundary';
import { loadSession, goToLogin, goToCabinet } from './shared/api/session';
import { readPersonIdFromLocation, readViewFromLocation } from './shared/api/locationParams';
import type { TreeSession } from './shared/api/session';
import { readStoredLang, translate } from './shared/i18n';
import './app/styles/index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

/**
 * Надписи до запуска приложения — на языке сайта (замечание владельца 09.10:
 * при немецком они были по-русски). Хука `useLang` здесь ещё нет, поэтому
 * язык читается напрямую из общего хранилища.
 */
const notice = (key: string): string => translate(readStoredLang(), key);

const root = createRoot(container);

/** Короткое сообщение на время загрузки и на случай сбоя. */
function renderNotice(text: string): void {
  root.render(
    <StrictMode>
      <div className="flex h-dvh items-center justify-center bg-ink p-6 text-center text-white/70">
        {text}
      </div>
    </StrictMode>
  );
}

function renderApp(session: TreeSession, focusPersonId: string | null, startView: 'relationships' | null): void {
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <QueryProvider>
          <App
            treeId={session.treeId}
            treeName={session.treeName}
            rootPersonId={session.rootPersonId}
            user={session.user}
            role={session.role}
            focusPersonId={focusPersonId}
            startView={startView}
          />
        </QueryProvider>
      </ErrorBoundary>
    </StrictMode>
  );
}

/**
 * Экран открывается только вошедшему: гостевого доступа в проекте нет.
 * Дерево берётся из адреса, если оно там названо, иначе — собственное
 * дерево пользователя.
 */
async function bootstrap(): Promise<void> {
  renderNotice(notice('boot.loading'));
  const result = await loadSession(window.location.pathname);

  if (result.kind === 'unauthenticated') {
    goToLogin();
    return;
  }

  if (result.kind === 'no-tree') {
    renderNotice(notice('boot.noTree'));
    goToCabinet();
    return;
  }

  // Ссылка из раздела ДНК: `/tree/<дерево>?person=<человек>` — дерево открывается на этом человеке;
  // фокус задаёт App после установки дерева (иначе её сброс затирает выбор).
  renderApp(result.session, readPersonIdFromLocation(window.location.search), readViewFromLocation(window.location.search));
}

bootstrap().catch((error: unknown) => {
  // Сбой сети или недоступный сервер: человек должен увидеть причину,
  // а не пустой экран. Подробности — в консоль, как требует раздел 4.
  console.error('[web-tree] не удалось начать сеанс', error);
  renderNotice(notice('boot.failed'));
});
