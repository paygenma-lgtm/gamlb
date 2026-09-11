import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Что показать вместо упавшего поддерева; получает ошибку и функцию сброса. */
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Граница ошибок. Ловит исключения при рендере дочернего поддерева, чтобы
 * падение канваса не уносило весь кабинет. Ошибки асинхронных запросов сюда
 * не попадают — их обрабатывает TanStack Query на уровне компонента.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Отправлять на сервер пока некуда — пишем в консоль, чтобы след не терялся.
    console.error('Сбой в дереве компонентов:', error, info.componentStack);
  }

  private readonly reset = () => this.setState({ error: null });

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);

    return (
      <div role="alert" className="m-4 rounded-lg border border-red-400/40 bg-red-500/10 p-4 text-sm text-red-100">
        <p className="mb-2 font-semibold">Что-то пошло не так при отображении раздела.</p>
        <p className="mb-3 text-red-100/80">{error.message}</p>
        <button type="button" onClick={this.reset} className="rounded-md border border-red-300/50 px-3 py-1.5">
          Попробовать снова
        </button>
      </div>
    );
  }
}
