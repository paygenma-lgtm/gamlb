import { useMutation } from '@tanstack/react-query';
import type { Person } from '@/entities/person/model/types';
import { useLang } from '@/shared/i18n/useLang';
import { setRootPerson } from '../api/rootPersonApi';

interface Props {
  readonly person: Person;
  /** Этот человек уже главный: вместо кнопки — отметка. */
  readonly isRoot: boolean;
  /** После сохранения на сервере: экран перестраивает дерево от этого человека. */
  readonly onChanged: (personId: string) => void;
}

/**
 * «Сделать главным»: от главного лица считается семейное родство и
 * ограничение по поколениям. Назначать может только владелец дерева — это
 * проверяет сервер, а панель показывает кнопку только ему.
 */
export function SetRootPersonButton({ person, isRoot, onChanged }: Props) {
  const { t } = useLang();
  const mutation = useMutation({
    mutationFn: () => setRootPerson(person.treeId, person.id),
    onSuccess: () => onChanged(person.id)
  });

  if (isRoot) {
    return (
      <p className="mt-3 w-full rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-center text-sm text-accent">
        {t('drawer.isRoot')}
      </p>
    );
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending || person.privacyMasked}
        className="w-full rounded-lg border border-white/[.16] bg-white/[.06] px-3 py-2 text-sm text-[#cfe0ec] transition disabled:opacity-50"
      >
        {t('drawer.setRoot')}
      </button>
      {mutation.isError ? (
        <p role="alert" className="mt-2 text-sm text-red-300">
          {t('drawer.setRootError')}
        </p>
      ) : null}
    </div>
  );
}
