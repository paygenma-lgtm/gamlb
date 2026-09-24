import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { personKeys, updatePerson } from '@/entities/person/api/personApi';
import type { Person, PersonInput } from '@/entities/person/model/types';
import { editPersonSchema, type EditPersonOutput, type EditPersonValues } from '../model/schema';
import { PersonPhotoButton } from '@/features/person-photo/ui/PersonPhotoButton';
import { documentFileUrl, initialsOf } from '@/shared/lib/safe';

interface Props {
  readonly person: Person;
  readonly onClose: () => void;
  readonly onSaved?: (personId: string) => void;
}

/** Тело PATCH: пол «не указан» на сервере — null, а не строка. */
type PersonPatch = Partial<Omit<PersonInput, 'sex'>> & { sex?: 'male' | 'female' | null };

/**
 * Редактор карточки человека (очередь 4.8, 20.09.2026).
 *
 * До него кнопка «Редактировать» в панели и карандаш на карточке переводили
 * экран в режим `edit-person`, который ничего не показывал. Форма
 * заполняется текущими данными и отправляет их целиком одним PATCH:
 * очищенное поле уходит пустой строкой, и сервер снимает значение.
 *
 * Доступность как у формы добавления: `role="dialog"`, фокус на первом
 * поле, Escape закрывает, Tab не выпускает фокус наружу.
 */
export function EditPersonModal({ person, onClose, onSaved }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors, isSubmitting }
  } = useForm<EditPersonValues>({
    resolver: zodResolver(editPersonSchema),
    defaultValues: {
      givenName: person.givenName,
      surname: person.surname,
      sex: person.sex,
      livingStatus: person.livingStatus,
      privacyStatus: person.privacyStatus,
      birthDate: person.birthDate ?? '',
      birthPlace: person.birthPlace ?? '',
      deathDate: person.deathDate ?? '',
      deathPlace: person.deathPlace ?? ''
    }
  });

  useEffect(() => setFocus('givenName'), [setFocus]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [onClose]
  );

  const mutation = useMutation({
    mutationFn: async (values: EditPersonOutput) => {
      const patch: PersonPatch = {
        givenName: values.givenName,
        surname: values.surname,
        sex: values.sex === 'unknown' ? null : values.sex,
        livingStatus: values.livingStatus,
        privacyStatus: values.privacyStatus,
        birthDate: values.birthDate,
        birthPlace: values.birthPlace,
        deathDate: values.deathDate,
        deathPlace: values.deathPlace
      };
      await updatePerson(person.treeId, person.id, patch as Partial<PersonInput>);
      return person.id;
    },
    onSuccess: async (personId) => {
      await queryClient.invalidateQueries({ queryKey: personKeys.all(person.treeId) });
      onSaved?.(personId);
      onClose();
    }
  });

  const submit = handleSubmit((values) => mutation.mutate(values as EditPersonOutput));
  const name = person.fullName || 'Без имени';

  // Фотография в окне правки берётся оригиналом, а не миниатюрой: кружок тут
  // крупнее, чем на карточке холста. Файла может не быть на диске — тогда
  // инициалы, как и в панели человека.
  const avatarUrl = documentFileUrl(person.treeId, person.avatarDocumentId);
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => setAvatarFailed(false), [avatarUrl]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-panel p-5 text-white sm:max-w-lg sm:rounded-2xl"
      >
        <h2 id={titleId} className="mb-1 text-lg font-semibold">
          Карточка: {name}
        </h2>
        <p className="mb-4 text-sm text-white/60">
          №{person.number > 0 ? person.number : '—'}. Связи правятся на дереве: кнопками добавления родни и удалением.
        </p>

        {/* Фотография и кнопка рядом с ней — как в окне правки старого виджета
            (очередь 4.9). Снимок виден сразу: иначе непонятно, что заменяешь. */}
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10 text-sm">
            {avatarUrl && !avatarFailed ? (
              <img
                src={avatarUrl}
                alt=""
                className="h-full w-full object-cover"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span aria-hidden="true">{initialsOf(name)}</span>
            )}
          </div>
          <PersonPhotoButton person={person} className="min-w-0 flex-1" />
        </div>

        {mutation.isError ? (
          <p role="alert" className="mb-3 rounded-md bg-red-500/15 px-3 py-2 text-sm text-red-100">
            Не удалось сохранить: {(mutation.error as Error).message}
          </p>
        ) : null}

        <form onSubmit={submit} noValidate className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Имя" error={errors.givenName?.message} required>
              <input {...register('givenName')} className={inputClass} autoComplete="off" />
            </Field>
            <Field label="Фамилия" error={errors.surname?.message}>
              <input {...register('surname')} className={inputClass} autoComplete="off" />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Пол">
              <select {...register('sex')} className={inputClass}>
                <option value="unknown">Не указан</option>
                <option value="male">Мужской</option>
                <option value="female">Женский</option>
              </select>
            </Field>
            <Field label="Статус">
              <select {...register('livingStatus')} className={inputClass}>
                <option value="unknown">Неизвестно</option>
                <option value="living">Жив(а)</option>
                <option value="deceased">Умер(ла)</option>
              </select>
            </Field>
            <Field label="Приватность">
              <select {...register('privacyStatus')} className={inputClass}>
                <option value="tree_members">Участники дерева</option>
                <option value="private">Только я</option>
                <option value="public">Все</option>
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Дата рождения" error={errors.birthDate?.message} hint="Можно неточно: 1890, ок. 1912">
              <input {...register('birthDate')} className={inputClass} autoComplete="off" />
            </Field>
            <Field label="Место рождения" error={errors.birthPlace?.message}>
              <input {...register('birthPlace')} className={inputClass} autoComplete="off" />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Дата смерти" error={errors.deathDate?.message}>
              <input {...register('deathDate')} className={inputClass} autoComplete="off" />
            </Field>
            <Field label="Место смерти" error={errors.deathPlace?.message}>
              <input {...register('deathPlace')} className={inputClass} autoComplete="off" />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-white/20 px-4 py-2">
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSubmitting || mutation.isPending}
              className="rounded-lg bg-accent px-4 py-2 font-semibold text-ink disabled:opacity-60"
            >
              {mutation.isPending ? 'Сохраняем…' : 'Сохранить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent';

function Field({
  label,
  error,
  hint,
  required,
  children
}: {
  label: string;
  error?: string | undefined;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <label className="block text-sm" htmlFor={id}>
      <span className="mb-1 block text-white/70">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </span>
      <div aria-describedby={hint ? `${id}-hint` : undefined} aria-invalid={error ? true : undefined}>
        {children}
      </div>
      {hint ? (
        <span id={`${id}-hint`} className="mt-1 block text-xs text-white/45">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="mt-1 block text-xs text-red-300">
          {error}
        </span>
      ) : null}
    </label>
  );
}
