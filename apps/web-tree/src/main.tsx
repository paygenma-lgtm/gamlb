import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { QueryProvider } from './app/providers/QueryProvider';
import { ErrorBoundary } from './shared/ui/ErrorBoundary';
import './app/styles/index.css';

/** Дерево выбирается снаружи (адрес вида /app/tree/:id); здесь берём его из пути. */
function readTreeIdFromLocation(): string {
  const match = window.location.pathname.match(/\/tree\/([0-9a-f-]{36})/i);
  return match?.[1] ?? '';
}

const container = document.getElementById('root');
if (!container) throw new Error('Не найден корневой элемент #root');

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryProvider>
        <App treeId={readTreeIdFromLocation()} />
      </QueryProvider>
    </ErrorBoundary>
  </StrictMode>
);
