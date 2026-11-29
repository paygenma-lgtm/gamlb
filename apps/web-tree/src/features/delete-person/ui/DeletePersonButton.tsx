import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deletePerson, personKeys } from '@/entities/person/api/personApi';
import { relationshipKeys } from '@/entities/relationship/api/relationshipApi';
import { treeGraphKeys } from '@/entities/family-graph/api/treeGraphApi';
import type { Person } from '@/entities/person/model/types';
import { useTreeStore } from '@/shared/model/treeStore';

interface Props {
  readonly person: Person;
  /** После удаления: закрыть панель, снять выделение. */
  readonly onDeleted: () => void;
}

/**
 * Удаление человека из дерева с подтверждением.
 *
 * Что происходит с графом — решает не клиент, а данные. Связи человека
 * удаляются на сервере каскадом; узел союза в графе не хранится, он
 * выводится из оставшихся связей, поэтому «уничтожать» его нечем и незачем:
 * при следующей загрузке дети переходят в союз оставшегося родителя (это
 * союз с одним партнёром — тот же ключ, что и для родителя-одиночки), а без
 * второго родителя остаются без связи наверх. Ни одного ребра на удалённого
 * человека остаться не может: их источник — сервер, и там их уже нет.
 *
 * Подтверждение двухшаговое и без `window.confirm`: диалог браузера
 * не переводится и не читается вспомогательными технологиями как часть
 * страницы.
 */
export function DeletePersonButton({ person, onDeleted }: Props) {
  const queryClient = useQueryClient();
  const forgetPerson = useTreeStore((state) => state.forgetPerson);
  const [armed, setArmed] = useState(false);

  const mutation = useMutation({
    mutationFn: () => deletePerson(person.treeId, person.id),
    onSuccess: async () => {
      // Состояние экрана чистится до перезагрузки данных: иначе на миг
      // останется выделение или свёрнутость несуществующего человека.
      forgetPerson(person.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: personKeys.all(person.treeId) }),
        queryClient.invalidateQueries({ queryKey: relationshipKeys.all(person.treeId) }),
        queryClient.invalidateQueries({ queryKey: treeGraphKeys.all(person.treeId) })
      ]);
      onDeleted();
    }
  });

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        // Того же размера, что остальные кнопки панели, отличается только красной
        // надписью и рамкой (решение владельца 03.10, №9).
        className="w-full rounded-lg border border-red-400/40 px-3 py-2 text-sm text-red-300 transition hover:bg-red-500/10"
      >
        Удалить из дерева
      </button>
    );
  }

  return (
    <div role="alertdialog" aria-labelledby="delete-person-title" className="rounded-md border border-red-400/40 bg-red-500/10 p-3 text-sm">
      <p id="delete-person-title" className="mb-2 text-red-100">
        Удалить <strong>{person.fullName || 'этого человека'}</strong> вместе со всеми его связями? Отменить это будет нельзя.
      </p>
      {mutation.isError ? (
        <p role="alert" className="mb-2 text-red-200">
          Не удалось удалить: {(mutation.error as Error).message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="rounded-md bg-red-500 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
        >
          {mutation.isPending ? 'Удаляю…' : 'Да, удалить'}
        </button>
        <button
          type="button"
          onClick={() => setArmed(false)}
          disabled={mutation.isPending}
          className="rounded-md border border-white/20 px-3 py-1.5 text-white/80"
        >
          Отмена
        </button>
      </div>
    </div>
  );
}
