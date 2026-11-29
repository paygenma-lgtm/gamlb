import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { personKeys, updatePerson } from '@/entities/person/api/personApi';
import type { Person, PersonInput } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { relationshipKeys, updateRelationship, type MarriagePatch } from '@/entities/relationship/api/relationshipApi';
import { treeGraphKeys } from '@/entities/family-graph/api/treeGraphApi';
import { editPersonSchema, type EditPersonOutput, type EditPersonValues } from '../model/schema';
import { composeDate, parseDateParts } from '../model/dateParts';
import { PersonPhotoButton } from '@/features/person-photo/ui/PersonPhotoButton';
import { documentFileUrl, initialsOf } from '@/shared/lib/safe';

interface Props {
  readonly person: Person;
  /** Связи дерева: из них берутся браки человека для блока супругов. */
  readonly relationships?: readonly Relationship[];
  /** Люди дерева: имя супруга в блоке брака. */
  readonly people?: readonly Person[];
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
/** Брак в блоке супругов: связь, супруг и правимые поля. */
interface MarriageDraft {
  readonly relationshipId: string;
  readonly spouse: Person | undefined;
  readonly marriageDate: string;
  readonly marriagePlace: string;
  readonly status: NonNullable<MarriagePatch['status']> | '';
}

const MARRIAGE_STATUS: readonly { value: MarriageDraft['status']; label: string }[] = [
  { value: '', label: 'Не указано' },
  { value: 'married', label: 'Женаты / замужем' },
  { value: 'divorced', label: 'Разведены' },
  { value: 'widowed', label: 'Вдовство' }
];

export function EditPersonModal({ person, relationships = [], people = [], onClose, onSaved }: Props) {
  const titleId = useId();

  // Дата по частям (этап Б, 03.10). Запись, которую не разобрать
  // («ок. 1912»), остаётся текстом как есть — форма её не угадывает.
  const birthParts = parseDateParts(person.birthDate ?? '');
  const deathParts = parseDateParts(person.deathDate ?? '');
  const toPrecision = (value: string | undefined): 'exact' | 'approx' | 'before' | 'after' =>
    value === 'approx' || value === 'before' || value === 'after' ? value : 'exact';
  const dialogRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    setFocus,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<EditPersonValues>({
    resolver: zodResolver(editPersonSchema),
    defaultValues: {
      givenName: person.givenName,
      surname: person.surname,
      patronymic: person.patronymic ?? '',
      maidenName: person.maidenName ?? '',
      birthDatePrecision: toPrecision(person.birthDatePrecision),
      birthDay: birthParts?.day ?? '',
      birthMonth: birthParts?.month ?? '',
      birthYear: birthParts?.year ?? '',
      deathDatePrecision: toPrecision(person.deathDatePrecision),
      deathDay: deathParts?.day ?? '',
      deathMonth: deathParts?.month ?? '',
      deathYear: deathParts?.year ?? '',
      burialPlace: person.burialPlace ?? '',
      sex: person.sex,
      livingStatus: person.livingStatus,
      privacyStatus: person.privacyStatus,
      grandmaNumber: person.grandmaNumber ?? '',
      birthDate: person.birthDate ?? '',
      birthPlace: person.birthPlace ?? '',
      deathDate: person.deathDate ?? '',
      deathPlace: person.deathPlace ?? ''
    }
  });

  useEffect(() => setFocus('givenName'), [setFocus]);

  // Пол и «жив / умер» — радиокнопки (этап А формы по образцу MyHeritage,
  // 03.10); у живого поля смерти скрыты, как на образце.
  const livingStatus = watch('livingStatus');
  // У мужчины девичьей фамилии нет (замечание владельца 10.10, №12): поле
  // скрыто, записанное значение не стирается — оно уходит при сохранении
  // таким, каким было.
  const isMale = watch('sex') === 'male';

  /**
   * Браки человека — по связям `spouse`, где он с любой стороны. Правятся
   * здесь же, под данными смерти, как блок «Жена: …» на образце.
   */
  const initialMarriages = useMemo<MarriageDraft[]>(() => {
    const byId = new Map(people.map((entry) => [entry.id, entry]));
    return relationships
      .filter((link) => link.type === 'spouse' && (link.fromPersonId === person.id || link.toPersonId === person.id))
      .map((link) => {
        const status: MarriageDraft['status'] =
          link.status === 'married' || link.status === 'divorced' || link.status === 'widowed' ? link.status : '';
        return {
          relationshipId: link.id,
          spouse: byId.get(link.fromPersonId === person.id ? link.toPersonId : link.fromPersonId),
          marriageDate: link.marriageDate ?? '',
          marriagePlace: link.marriagePlace ?? '',
          status
        };
      });
  }, [people, person.id, relationships]);
  const [marriages, setMarriages] = useState<MarriageDraft[]>(initialMarriages);
  const changeMarriage = (index: number, patch: Partial<MarriageDraft>) =>
    setMarriages((list) => list.map((entry, at) => (at === index ? { ...entry, ...patch } : entry)));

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
        patronymic: values.patronymic,
        maidenName: values.maidenName,
        birthDatePrecision: values.birthDatePrecision,
        deathDatePrecision: values.deathDatePrecision,
        burialPlace: values.burialPlace,
        sex: values.sex === 'unknown' ? null : values.sex,
        livingStatus: values.livingStatus,
        privacyStatus: values.privacyStatus,
        grandmaNumber: values.grandmaNumber,
        birthDate: birthParts ? composeDate({ day: values.birthDay, month: values.birthMonth, year: values.birthYear }) : values.birthDate,
        birthPlace: values.birthPlace,
        deathDate: deathParts ? composeDate({ day: values.deathDay, month: values.deathMonth, year: values.deathYear }) : values.deathDate,
        deathPlace: values.deathPlace
      };
      await updatePerson(person.treeId, person.id, patch as Partial<PersonInput>);
      // Браки — только изменённые, каждый своим PATCH связи.
      for (const [index, draft] of marriages.entries()) {
        const before = initialMarriages[index];
        if (
          before &&
          before.marriageDate === draft.marriageDate &&
          before.marriagePlace === draft.marriagePlace &&
          before.status === draft.status
        )
          continue;
        await updateRelationship(person.treeId, draft.relationshipId, {
          marriageDate: draft.marriageDate.trim(),
          marriagePlace: draft.marriagePlace.trim(),
          ...(draft.status ? { status: draft.status } : {})
        });
      }
      return person.id;
    },
    onSuccess: async (personId) => {
      await queryClient.invalidateQueries({ queryKey: personKeys.all(person.treeId) });
      await queryClient.invalidateQueries({ queryKey: relationshipKeys.all(person.treeId) });
      await queryClient.invalidateQueries({ queryKey: treeGraphKeys.all(person.treeId) });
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
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-panel p-4 text-white sm:max-w-xl sm:rounded-2xl"
      >
        <h2 id={titleId} className="mb-0.5 text-base font-semibold">
          Карточка: {name}
        </h2>
        <p className="mb-3 text-xs text-white/60">
          №{person.number > 0 ? person.number : '—'}. Связи правятся на дереве: кнопками добавления родни и удалением.
        </p>

        {/* Фотография и кнопка рядом с ней — как в окне правки старого виджета
            (очередь 4.9). Снимок виден сразу: иначе непонятно, что заменяешь. */}
        <div className="mb-3 flex items-center gap-2">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10 text-xs">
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
          <p role="alert" className="mb-2 rounded-md bg-red-500/15 px-3 py-1.5 text-[13px] text-red-100">
            Не удалось сохранить: {(mutation.error as Error).message}
          </p>
        ) : null}

        <form onSubmit={submit} noValidate className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="Имя" error={errors.givenName?.message} required>
              <input {...register('givenName')} className={inputClass} autoComplete="off" />
            </Field>
            <Field label="Фамилия" error={errors.surname?.message}>
              <input {...register('surname')} className={inputClass} autoComplete="off" />
            </Field>
            <Field label="Отчество" error={errors.patronymic?.message}>
              <input {...register('patronymic')} className={inputClass} autoComplete="off" />
            </Field>
            {isMale ? null : (
              <Field label="Девичья фамилия" error={errors.maidenName?.message}>
                <input {...register('maidenName')} className={inputClass} autoComplete="off" />
              </Field>
            )}
          </div>

          <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            <legend className="sr-only">Пол</legend>
            <label className="flex items-center gap-1.5">
              <input type="radio" value="male" {...register('sex')} className="accent-accent" /> Мужчина
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" value="female" {...register('sex')} className="accent-accent" /> Женщина
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" value="unknown" {...register('sex')} className="accent-accent" /> Неизвестно
            </label>
          </fieldset>

          {/* Приватность и GRANDMA — по половине строки: в трети «Участники
              дерева» обрезалось (замечание владельца 10.10, №2 «расширь»). */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="Приватность">
              <select {...register('privacyStatus')} className={inputClass}>
                <option value="tree_members">Участники дерева</option>
                <option value="private">Только я</option>
                <option value="public">Все</option>
              </select>
            </Field>
            {/* Номер в GRANDMA рядом с приватностью (решение владельца 10.10.2026). */}
            <Field label="GRANDMA №" error={errors.grandmaNumber?.message}>
              <input {...register('grandmaNumber')} inputMode="numeric" placeholder="#1605340" className={inputClass} />
            </Field>
          </div>

          {/* Дата — во всю ширину: четыре поля (точность, день, месяц, год)
              в половину строки не помещались, и год ложился поверх места
              (замечание владельца 09.10, вариант «а»). */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2">
            <DateField
              label="Дата рождения"
              parsed={birthParts !== null}
              precision={register('birthDatePrecision')}
              day={register('birthDay')}
              month={register('birthMonth')}
              year={register('birthYear')}
              raw={register('birthDate')}
              error={errors.birthYear?.message ?? errors.birthDay?.message ?? errors.birthMonth?.message ?? errors.birthDate?.message}
            />
            </div>
            {/* Места — во всю ширину: длинные названия не помещались в половину
                (замечание владельца 10.10, №2). */}
            <div className="sm:col-span-2">
              <Field label="Место рождения" error={errors.birthPlace?.message}>
                <input {...register('birthPlace')} className={inputClass} autoComplete="off" />
              </Field>
            </div>
          </div>

          <fieldset className="flex flex-wrap gap-x-4 gap-y-1 border-t border-white/10 pt-2 text-[13px]">
            <legend className="sr-only">Жив или умер</legend>
            <label className="flex items-center gap-1.5">
              <input type="radio" value="living" {...register('livingStatus')} className="accent-accent" /> Жив
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" value="deceased" {...register('livingStatus')} className="accent-accent" /> Умер
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" value="unknown" {...register('livingStatus')} className="accent-accent" /> Неизвестно
            </label>
          </fieldset>

          {livingStatus !== 'living' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="sm:col-span-2">
              <DateField
                label="Дата смерти"
                parsed={deathParts !== null}
                precision={register('deathDatePrecision')}
                day={register('deathDay')}
                month={register('deathMonth')}
                year={register('deathYear')}
                raw={register('deathDate')}
                error={errors.deathYear?.message ?? errors.deathDay?.message ?? errors.deathMonth?.message ?? errors.deathDate?.message}
              />
              </div>
              <div className="sm:col-span-2">
                <Field label="Место смерти" error={errors.deathPlace?.message}>
                  <input {...register('deathPlace')} className={inputClass} autoComplete="off" />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Место захоронения" error={errors.burialPlace?.message}>
                  <input {...register('burialPlace')} className={inputClass} autoComplete="off" />
                </Field>
              </div>
            </div>
          ) : null}

          {marriages.map((marriage, index) => {
            const spouseName = marriage.spouse?.fullName || 'Без имени';
            const spouseLabel =
              marriage.spouse?.sex === 'female' ? 'Жена' : marriage.spouse?.sex === 'male' ? 'Муж' : 'Супруг(а)';
            return (
              <section
                key={marriage.relationshipId}
                className="space-y-2 border-t border-white/10 pt-2"
                aria-label={`${spouseLabel}: ${spouseName}`}
              >
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-white/70">
                  {spouseLabel}: {spouseName}
                  {marriage.spouse && marriage.spouse.number > 0 ? `, №${marriage.spouse.number}` : ''}
                </h3>
                <Field label="Отношения">
                  <select
                    value={marriage.status}
                    onChange={(event) => changeMarriage(index, { status: event.target.value as MarriageDraft['status'] })}
                    className={inputClass}
                  >
                    {MARRIAGE_STATUS.map((option) => (
                      <option key={option.value || 'none'} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Field label="Дата свадьбы">
                    <input
                      value={marriage.marriageDate}
                      onChange={(event) => changeMarriage(index, { marriageDate: event.target.value })}
                      maxLength={60}
                      className={inputClass}
                      autoComplete="off"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                  <Field label="Место бракосочетания">
                    <input
                      value={marriage.marriagePlace}
                      onChange={(event) => changeMarriage(index, { marriagePlace: event.target.value })}
                      maxLength={200}
                      className={inputClass}
                      autoComplete="off"
                    />
                  </Field>
                  </div>
                </div>
              </section>
            );
          })}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="rounded-lg border border-white/20 px-3 py-1.5 text-[13px]">
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSubmitting || mutation.isPending}
              className="rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-1.5 text-[13px] font-semibold disabled:opacity-60"
            >
              {mutation.isPending ? 'Сохраняем…' : 'Сохранить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/**
 * Дата как в форме MyHeritage: точность (точно / около / до / после), день,
 * месяц, год. Если записанную дату разобрать нельзя («ок. 1912»), вместо
 * частей — поле с записью как есть: правится текстом, ничего не теряется.
 */
function DateField({
  label,
  parsed,
  precision,
  day,
  month,
  year,
  raw,
  error
}: {
  label: string;
  parsed: boolean;
  precision: UseFormRegisterReturn;
  day: UseFormRegisterReturn;
  month: UseFormRegisterReturn;
  year: UseFormRegisterReturn;
  raw: UseFormRegisterReturn;
  error?: string | undefined;
}) {
  return (
    <Field label={label} error={error} hint={parsed ? undefined : 'Записано не по частям — правится как есть'}>
      <div className="flex gap-1.5">
        <select {...precision} aria-label={`${label}: точность`} className={`${inputClass} !w-auto`}>
          <option value="exact">Точно</option>
          <option value="approx">Около</option>
          <option value="before">До</option>
          <option value="after">После</option>
        </select>
        {parsed ? (
          <>
            <select {...day} aria-label={`${label}: день`} className={`${inputClass} !w-auto`}>
              <option value="">—</option>
              {Array.from({ length: 31 }, (_unused, index) => String(index + 1).padStart(2, '0')).map((value) => (
                <option key={value} value={value}>
                  {Number(value)}
                </option>
              ))}
            </select>
            <select {...month} aria-label={`${label}: месяц`} className={`${inputClass} !w-auto`}>
              <option value="">—</option>
              {MONTHS.map((name, index) => (
                <option key={name} value={String(index + 1).padStart(2, '0')}>
                  {name}
                </option>
              ))}
            </select>
            <input
              {...year}
              aria-label={`${label}: год`}
              inputMode="numeric"
              maxLength={4}
              placeholder="год"
              className={`${inputClass} !w-20`}
              autoComplete="off"
            />
          </>
        ) : (
          <input {...raw} aria-label={label} className={inputClass} autoComplete="off" />
        )}
      </div>
    </Field>
  );
}

const inputClass =
  'w-full rounded-lg border border-white/15 bg-black/20 px-2.5 py-1.5 text-[13px] outline-none focus:border-accent focus:ring-1 focus:ring-accent';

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
    <label className="block text-xs" htmlFor={id}>
      <span className="mb-0.5 block text-white/70">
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
