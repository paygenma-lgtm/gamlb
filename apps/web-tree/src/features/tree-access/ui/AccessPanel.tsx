import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accessKeys, fetchAccess, grantAccess, revokeAccess } from '../api/accessApi';

interface Props {
  readonly treeId: string;
}

const ERROR_TEXT: Record<string, string> = {
  USER_NOT_FOUND: 'Пользователь с такой почтой не зарегистрирован.',
  CANNOT_GRANT_SELF: 'Себе доступ открывать не нужно.'
};

/**
 * Панель доступов: кто уже видит дерево, и приглашение по почте.
 * Доступ выдаётся только зарегистрированным — сервер ищет пользователя
 * по адресу и отправляет ему сообщение в кабинет.
 */
export function AccessPanel({ treeId }: Props) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [email, setEmail] = useState('');

  const list = useQuery({
    queryKey: accessKeys.all(treeId),
    queryFn: ({ signal }) => fetchAccess(treeId, signal)
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: accessKeys.all(treeId) });

  const grant = useMutation({
    mutationFn: (value: string) => grantAccess(treeId, value),
    onSuccess: async () => {
      setEmail('');
      await invalidate();
    }
  });

  const revoke = useMutation({
    mutationFn: (userId: string) => revokeAccess(treeId, userId),
    onSuccess: invalidate
  });

  const grantError = grant.error instanceof Error ? grant.error.message : null;

  return (
    <div className="w-80 text-sm">
      <h3 className="mb-2 font-semibold text-accent">Доступ к дереву</h3>

      {list.isLoading ? <p className="text-white/60">Загружаю список…</p> : null}
      {list.isError ? (
        <p role="alert" className="text-red-200">
          Не удалось загрузить список.
        </p>
      ) : null}

      {list.data && list.data.length === 0 ? (
        <p className="text-white/60">Пока никому, кроме вас.</p>
      ) : null}

      {list.data && list.data.length > 0 ? (
        <ul className="mb-3 max-h-40 overflow-y-auto">
          {list.data.map((entry) => (
            <li key={entry.user_id} className="flex items-center justify-between gap-2 py-1">
              <span className="truncate">
                {entry.name ? `${entry.name} · ` : ''}
                {entry.email}
              </span>
              <button
                type="button"
                onClick={() => revoke.mutate(entry.user_id)}
                disabled={revoke.isPending}
                className="shrink-0 text-xs text-white/60 hover:text-red-200"
                aria-label={`Закрыть доступ: ${entry.email}`}
              >
                убрать
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = email.trim().toLowerCase();
          if (value) grant.mutate(value);
        }}
        className="flex flex-col gap-2"
      >
        <label htmlFor={inputId} className="text-white/70">
          Открыть доступ по почте
        </label>
        <div className="flex gap-2">
          <input
            id={inputId}
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-white outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={grant.isPending}
            className="rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-2 font-semibold disabled:opacity-50"
          >
            {grant.isPending ? '…' : 'Открыть'}
          </button>
        </div>
        {grantError ? (
          <p role="alert" className="text-red-200">
            {ERROR_TEXT[grantError] ?? `Не удалось: ${grantError}`}
          </p>
        ) : null}
      </form>
    </div>
  );
}
