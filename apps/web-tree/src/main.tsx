import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { QueryProvider } from './app/providers/QueryProvider';
import { ErrorBoundary } from './shared/ui/ErrorBoundary';
import { loadSession, goToLogin, goToCabinet } from './shared/api/session';
import type { TreeSession } from './shared/api/session';
import './app/styles/index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Не найден корневой элемент #root');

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

function renderApp(session: TreeSession): void {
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
  renderNotice('Загрузка древа…');
  const result = await loadSession(window.location.pathname);

  if (result.kind === 'unauthenticated') {
    goToLogin();
    return;
  }

  if (result.kind === 'no-tree') {
    renderNotice('У вас пока нет дерева — открываем кабинет, чтобы его создать.');
    goToCabinet();
    return;
  }

  renderApp(result.session);
}

bootstrap().catch((error: unknown) => {
  // Сбой сети или недоступный сервер: человек должен увидеть причину,
  // а не пустой экран. Подробности — в консоль, как требует раздел 4.
  console.error('[web-tree] не удалось начать сеанс', error);
  renderNotice('Не удалось загрузить древо. Обновите страницу или попробуйте позже.');
});
