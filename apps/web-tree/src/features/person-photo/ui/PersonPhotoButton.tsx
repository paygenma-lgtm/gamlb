import { useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { personKeys } from '@/entities/person/api/personApi';
import { treeGraphKeys } from '@/entities/family-graph/api/treeGraphApi';
import type { Person } from '@/entities/person/model/types';
import { ApiError } from '@/shared/api/client';
import { useLang } from '@/shared/i18n/useLang';
import { setAvatar, uploadDocument } from '../api/photoApi';

interface Props {
  readonly person: Person;
  /** Подпись на кнопке. По умолчанию зависит от того, есть ли уже фотография. */
  readonly label?: string;
  readonly className?: string;
}

/** Что сервер принимает как изображение (`ALLOWED_DOCUMENT_TYPES` без PDF). */
const ACCEPTED = 'image/jpeg,image/png,image/webp,image/gif,image/heic';

/** Предел загрузки на сервере — 25 МБ (`multer`, `limits.fileSize`). */
const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Ошибка словами, а не кодом.
 *
 * Молча потерянный файл — худший исход: человек не понимает, загрузилось или
 * нет, и жмёт ещё раз. Поэтому у каждой известной причины свой текст.
 */
function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'UNSUPPORTED_FILE_TYPE') return 'photo.badType';
    if (error.code === 'FILE_REQUIRED') return 'photo.noFile';
    if (error.status === 413) return 'photo.tooLarge';
    if (error.status === 404) return 'photo.noPerson';
    if (error.status === 403) return 'photo.noRights';
  }
  return 'photo.failed';
}

/**
 * Кнопка «Фото» в карточке человека.
 *
 * Возвращает возможность, которой на этом экране не было вовсе: до 25.09.2026
 * фотографию можно было только смотреть, а загружали её в старом виджете на
 * главной. Порядок действий взят оттуда же: файл уходит документом с привязкой
 * к человеку, затем этот документ назначается портретом.
 *
 * Кадрирования здесь нет: снимок ставится по центру без увеличения. Подгонка —
 * отдельная задача, до неё круглый шаблон обрезает фотографию кружком сам.
 */
export function PersonPhotoButton({ person, label, className }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { t } = useLang();

  const mutation = useMutation({
    mutationFn: async (file: File) => {
      const documentId = await uploadDocument(person.treeId, person.id, file);
      await setAvatar(person.treeId, person.id, documentId);
    },
    onSuccess: async () => {
      setError(null);
      // Карточка на холсте, панель и список персон читают одни и те же данные:
      // обновляется весь список, иначе фотография появится только после
      // перезагрузки страницы.
      await queryClient.invalidateQueries({ queryKey: personKeys.all(person.treeId) });
      await queryClient.invalidateQueries({ queryKey: treeGraphKeys.all(person.treeId) });
    },
    onError: (cause) => setError(errorKey(cause))
  });

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError('photo.tooLarge');
      return;
    }
    setError(null);
    mutation.mutate(file);
  };

  const text = label ?? t(person.avatarDocumentId ? 'photo.replace' : 'photo.add');

  return (
    <div className={className}>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPTED}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Значение сбрасывается сразу: иначе повторный выбор того же файла
          // не вызовет события, и кнопка будет выглядеть сломанной.
          event.target.value = '';
          pick(file);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={mutation.isPending}
        className="w-full rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-2 text-sm transition disabled:opacity-60"
      >
        {mutation.isPending ? t('photo.uploading') : text}
      </button>
      {error ? (
        <p role="alert" className="mt-1.5 text-[12px] leading-snug text-red-300">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}
