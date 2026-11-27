import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createPerson, personKeys, updatePerson } from '@/entities/person/api/personApi';
import { createRelationship, relationshipKeys } from '@/entities/relationship/api/relationshipApi';
import { treeGraphKeys } from '@/entities/family-graph/api/treeGraphApi';
import type { RelativeKind } from '@/entities/relationship/model/relativeKinds';
import { defaultSexFor, kindByName, linksForNewRelative, relativesOf } from '@/entities/relationship/model/relativeKinds';
import { wouldCreateCycle } from '@/widgets/tree-canvas/model/visibility';
import type { Relationship } from '@/entities/relationship/model/types';
import type { Person, PersonInput } from '@/entities/person/model/types';
import { personFormSchema, type PersonFormOutput, type PersonFormValues } from '../model/schema';
import {
  NEW_PARENT,
  defaultSecondParent,
  fatherSurname,
  secondParentRole,
  spousesByMarriage
} from '../model/childParents';
import { useLang } from '@/shared/i18n/useLang';

interface Props {
  treeId: string;
  /** Список людей дерева — источник для выпадающих списков «мать», «отец», «супруг». */
  people: Person[];
  /** Связи дерева — нужны проверке, не замкнёт ли новая связь цикл. */
  relationships: Relationship[];
  /** Человек, от карточки которого открыли добавление; подставляется в связь по умолчанию. */
  anchorId?: string | null;
  /**
   * Вид родства с нажатой кнопки вокруг карточки. Задаёт пол по умолчанию и
   * связи, которые создадутся сами. `null` — добавление без связи.
   */
  kind?: RelativeKind | null;
  /** Кто станет супругом нового человека — подставляется в поле «Супруг(а)». */
  spouseOfId?: string | null;
  onClose: () => void;
  onCreated?: (personId: string) => void;
  /**
   * «+ Добавить нового» второго родителя: ребёнок сохранён, открыть форму
   * его второго родителя — супруга `anchorId`.
   */
  onAddSecondParent?: (childId: string, anchorId: string, kind: RelativeKind) => void;
}

/** Пустая строка означает «поле не заполнено» — на сервер её слать не нужно. */
function omitEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Модальное окно создания человека с валидацией и связями.
 *
 * Порядок действий важен: сервер не умеет создавать человека вместе со связями
 * одним запросом, поэтому сначала создаётся карточка, а затем по её идентификатору
 * добавляются отношения. Если часть связей не создастся, человек всё равно
 * останется в дереве — это лучше, чем откатывать уже введённые данные.
 *
 * Доступность: диалог помечен `role="dialog"` с `aria-modal`, фокус уводится
 * на первое поле, Escape закрывает окно, фокус зациклен внутри окна.
 */
export function AddPersonModal({
  treeId,
  people,
  relationships,
  anchorId = null,
  kind = null,
  spouseOfId = null,
  onClose,
  onCreated,
  onAddSecondParent
}: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const { t } = useLang();

  /**
   * Вид родства и человек, от которого добавляют. Оба нужны до формы: от них
   * зависит пол по умолчанию и подпись в заголовке.
   */
  const definition = kind === null ? undefined : kindByName(kind);
  const anchor = anchorId === null ? undefined : people.find((person) => person.id === anchorId);
  const anchorName = anchor ? anchor.fullName || 'Без имени' : '';

  /**
   * Сын или дочь от карточки: тот, у кого нажали «+», уже родитель, второго
   * выбирают из его супругов (решение владельца 04.10, `childParents.ts`).
   */
  const childMode = definition?.role === 'child' && anchor !== undefined;
  const isDaughter = definition?.kind === 'daughter';
  const spouses = useMemo(
    () => (childMode && anchorId ? spousesByMarriage(people, relationships, anchorId) : []),
    [anchorId, childMode, people, relationships]
  );
  const initialSecond = childMode ? defaultSecondParent(spouses) : '';
  const secondRole = secondParentRole(anchor);
  const initialSurname = childMode
    ? fatherSurname(anchor, spouses.find((spouse) => spouse.id === initialSecond))
    : '';

  const {
    register,
    handleSubmit,
    setFocus,
    setValue,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<PersonFormValues>({
    resolver: zodResolver(personFormSchema),
    defaultValues: {
      // Пол берётся из вида родства: у сына он мужской, у дочери женский,
      // у супруга — противоположный полу выбранного человека.
      sex: definition ? defaultSexFor(definition, anchor) : 'unknown',
      livingStatus: 'unknown',
      childIds: [],
      secondParentId: initialSecond,
      surname: initialSurname,
      maidenName: isDaughter ? initialSurname : ''
    }
  });

  useEffect(() => setFocus('givenName'), [setFocus]);

  /**
   * Сменили второго родителя — фамилия отца следует за ним, но только пока
   * человек не исправил её руками. Ручной ввод отмечается отдельно:
   * `dirtyFields` формы для этого не годится — он считает поле изменённым,
   * как только значение отличается от начального, даже если его поменяла
   * сама подстановка (проверка 04.10: после «не указан» фамилия больше не
   * возвращалась).
   */
  const typedByHand = useRef({ surname: false, maidenName: false });
  const secondParentId = watch('secondParentId');
  const isMale = watch('sex') === 'male';
  useEffect(() => {
    if (!childMode) return;
    const second = spouses.find((spouse) => spouse.id === secondParentId);
    const surname = fatherSurname(anchor, second);
    if (!typedByHand.current.surname) setValue('surname', surname);
    if (isDaughter && !typedByHand.current.maidenName) setValue('maidenName', surname);
  }, [anchor, childMode, isDaughter, secondParentId, setValue, spouses]);

  /** Escape закрывает окно; Tab не выпускает фокус за пределы диалога. */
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
    mutationFn: async (values: PersonFormOutput) => {
      const input: PersonInput = {
        givenName: values.givenName.trim(),
        ...(omitEmpty(values.surname) ? { surname: omitEmpty(values.surname) as string } : {}),
        sex: values.sex,
        livingStatus: values.livingStatus,
        ...(omitEmpty(values.birthDate) ? { birthDate: omitEmpty(values.birthDate) as string } : {}),
        ...(omitEmpty(values.birthPlace) ? { birthPlace: omitEmpty(values.birthPlace) as string } : {}),
        ...(omitEmpty(values.deathDate) ? { deathDate: omitEmpty(values.deathDate) as string } : {}),
        ...(omitEmpty(values.deathPlace) ? { deathPlace: omitEmpty(values.deathPlace) as string } : {})
      };

      // Новый человек сам циклов не создаёт — его ещё нет в связях. Цикл
      // возможен, если один из выбранных детей уже предок одного из выбранных
      // родителей: тогда через нового человека ветвь замкнулась бы сама на
      // себя. Проверяем до записи — иначе человек будет создан, а связь
      // отвергнута, и в дереве останется одиночка.
      const secondParent =
        childMode && values.secondParentId && values.secondParentId !== NEW_PARENT ? values.secondParentId : '';
      const parentIds = [values.motherId, values.fatherId, secondParent].filter((id): id is string => Boolean(id));
      parentIds.forEach((parentId) => {
        values.childIds.forEach((childId) => {
          if (wouldCreateCycle(relationships, parentId, childId)) {
            throw new Error('CYCLE_PARENT_IS_DESCENDANT');
          }
        });
      });

      const personId = await createPerson(treeId, input);

      // Связи: родители указывают на нового человека, дети — от него.
      const links: Array<Promise<void>> = [];
      // Девичью фамилию сервер при создании не записывает, только при правке —
      // поэтому она идёт следом отдельным запросом (до 04.10 молча терялась).
      // У мужчины девичьей фамилии нет (№12): поле скрыто, и введённое до
      // смены пола не записывается.
      const maidenName = values.sex === 'male' ? undefined : omitEmpty(values.maidenName);
      if (maidenName) links.push(updatePerson(treeId, personId, { maidenName }));
      if (secondParent) {
        links.push(createRelationship(treeId, { fromPersonId: secondParent, toPersonId: personId, relationType: 'parent' }));
      }
      if (values.motherId) links.push(createRelationship(treeId, { fromPersonId: values.motherId, toPersonId: personId, relationType: 'parent' }));
      if (values.fatherId) links.push(createRelationship(treeId, { fromPersonId: values.fatherId, toPersonId: personId, relationType: 'parent' }));
      if (values.spouseId) links.push(createRelationship(treeId, { fromPersonId: personId, toPersonId: values.spouseId, relationType: 'spouse' }));
      values.childIds.forEach((childId) =>
        links.push(createRelationship(treeId, { fromPersonId: personId, toPersonId: childId, relationType: 'parent' }))
      );

      // Связь с нажатой кнопки. Для брата и сестры это не одна связь, а ещё и
      // общие родители: без них новый человек встанет в верхний ряд сам по
      // себе, потому что поколение считается по родителям.
      if (definition && anchorId) {
        linksForNewRelative(relationships, anchorId, personId, definition).forEach((link) =>
          links.push(createRelationship(treeId, link))
        );
      }

      await Promise.all(links);

      return personId;
    },
    onSuccess: async (personId, values) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: personKeys.all(treeId) }),
        queryClient.invalidateQueries({ queryKey: relationshipKeys.all(treeId) }),
        queryClient.invalidateQueries({ queryKey: treeGraphKeys.all(treeId) })
      ]);
      onCreated?.(personId);
      onClose();
      // «+ Добавить нового»: сразу форма второго родителя этого ребёнка.
      // Пол первого не указан — он считается носителем фамилии (как в
      // `fatherSurname`), и второй родитель предлагается матерью.
      if (childMode && anchorId && values.secondParentId === NEW_PARENT) {
        onAddSecondParent?.(personId, anchorId, secondRole === 'father' ? 'father' : 'mother');
      }
    }
  });

  const options = useMemo(
    () => people.map((p) => ({ id: p.id, label: p.fullName || 'Без имени' })),
    [people]
  );

  /**
   * Какие поля связей нужны (решения владельца 04.10: «слишком много „не
   * указан“»). Раньше у каждого вида родни были четыре общих списка на всё
   * дерево. Теперь:
   * - «Мать» и «Отец» — только при добавлении без «+»;
   * - брат и сестра — без полей: родители подставляются те же, что у человека;
   * - отец и мать — одно поле «Супруг(а)»: второй родитель человека, если он
   *   уже записан (один — подставлен);
   * - супруг — поле «Дети»: только дети человека, общие дети пары;
   * - сын и дочь — поле второго родителя (выше).
   */
  const role = definition?.role;
  const showParentFields = !definition;
  const anchorParents = useMemo(
    () => (anchorId && role === 'parent' ? relativesOf(relationships, anchorId, 'parent') : []),
    [anchorId, relationships, role]
  );
  const spouseOptions = useMemo(
    () =>
      role === 'parent'
        ? options.filter((option) => anchorParents.includes(option.id) || option.id === spouseOfId)
        : options,
    [anchorParents, options, role, spouseOfId]
  );
  const childOptions = useMemo(() => {
    if (role !== 'spouse' || !anchorId) return options;
    const children = relativesOf(relationships, anchorId, 'child');
    return options.filter((option) => children.includes(option.id));
  }, [anchorId, options, relationships, role]);
  const showSpouseField = !definition || role === 'parent';
  const showChildrenField = !definition || (role === 'spouse' && childOptions.length > 0);
  const spouseDefault =
    spouseOfId ??
    (role === 'parent' ? (anchorParents.length === 1 ? (anchorParents[0] as string) : '') : definition ? '' : anchorId ?? '');
  const showLinks = childMode || showParentFields || showSpouseField || showChildrenField;

  const submit = handleSubmit((values) => mutation.mutate(values as PersonFormOutput));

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
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-panel p-5 text-white sm:max-w-2xl sm:rounded-2xl"
      >
        <h2 id={titleId} className="mb-1 text-lg font-semibold">
          {definition ? `${t('add.title')}: ${t(definition.labelKey).toLowerCase()}` : t('add.title')}
        </h2>
        {definition && anchorName ? (
          <p className="mb-4 text-sm text-white/60">
            {t('add.relationHint')}: {t(definition.labelKey).toLowerCase()} — {anchorName}
            {definition.role === 'sibling' ? ' Родители будут те же, что у него.' : ''}
          </p>
        ) : (
          <div className="mb-4" />
        )}

        {mutation.isError ? (
          <p role="alert" className="mb-3 rounded-md bg-red-500/15 px-3 py-2 text-sm text-red-100">
            {(mutation.error as Error).message === 'CYCLE_PARENT_IS_DESCENDANT'
              ? 'Так связать нельзя: выбранный ребёнок уже является предком выбранного родителя.'
              : `Не удалось сохранить: ${(mutation.error as Error).message}`}
          </p>
        ) : null}

        <form onSubmit={submit} noValidate className="space-y-3">
          <Field label="Имя" error={errors.givenName?.message} required>
            <input {...register('givenName')} className={inputClass} autoComplete="off" />
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Фамилия" error={errors.surname?.message}>
              <input
                {...register('surname', { onChange: () => (typedByHand.current.surname = true) })}
                className={inputClass}
                autoComplete="off"
              />
            </Field>
            {isMale ? null : (
              <Field label="Девичья фамилия" error={errors.maidenName?.message}>
                <input
                  {...register('maidenName', { onChange: () => (typedByHand.current.maidenName = true) })}
                  className={inputClass}
                  autoComplete="off"
                />
              </Field>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                <option value="living">Жив</option>
                <option value="deceased">Умер</option>
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Дата рождения" error={errors.birthDate?.message} hint="Можно неточно: 1890, ок. 1912">
              <input {...register('birthDate')} className={inputClass} autoComplete="off" />
            </Field>
            {/* Места — во всю ширину, как в «Карточке» (замечание владельца
                10.10, №2: длинные названия не помещались). */}
            <div className="sm:col-span-2">
              <Field label="Место рождения" error={errors.birthPlace?.message}>
                <input {...register('birthPlace')} className={inputClass} autoComplete="off" />
              </Field>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Дата смерти" error={errors.deathDate?.message}>
              <input {...register('deathDate')} className={inputClass} autoComplete="off" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Место смерти" error={errors.deathPlace?.message}>
                <input {...register('deathPlace')} className={inputClass} autoComplete="off" />
              </Field>
            </div>
          </div>

          {showLinks ? (
            <fieldset className="space-y-3 rounded-lg border border-white/10 p-3">
              <legend className="px-1 text-sm text-white/70">Связи</legend>
              {childMode ? (
                <>
                  <p className="text-sm">
                    <span className="text-white/70">
                      {secondRole === 'mother' ? 'Отец' : secondRole === 'father' ? 'Мать' : 'Родитель'}:{' '}
                    </span>
                    {anchorName}
                  </p>
                  <Field
                    label={secondRole === 'mother' ? 'Мать' : secondRole === 'father' ? 'Отец' : 'Второй родитель'}
                    error={errors.secondParentId?.message}
                    {...(spouses.length > 1 ? { hint: 'Браков несколько — выберите, от какого брака ребёнок' } : {})}
                  >
                    <select {...register('secondParentId')} className={inputClass}>
                      <option value="">— не указан —</option>
                      {spouses.map((spouse) => (
                        <option key={spouse.id} value={spouse.id}>
                          {spouse.fullName || 'Без имени'}
                        </option>
                      ))}
                      <option value={NEW_PARENT}>+ Добавить нового</option>
                    </select>
                  </Field>
                </>
              ) : showParentFields ? (
                <>
                  <Field label="Мать" error={errors.motherId?.message}>
                    <select {...register('motherId')} className={inputClass} defaultValue="">
                      <option value="">— не указана —</option>
                      {options.map((o) => (
                        <option key={o.id} value={o.id}>{o.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Отец" error={errors.fatherId?.message}>
                    <select {...register('fatherId')} className={inputClass} defaultValue="">
                      <option value="">— не указан —</option>
                      {options.map((o) => (
                        <option key={o.id} value={o.id}>{o.label}</option>
                      ))}
                    </select>
                  </Field>
                </>
              ) : null}
              {/* У сына и дочери нет полей «Супруг(а)» и «Дети» (решения владельца
                  04.10): новорождённому их не указывают; в форме одно поле второго
                  родителя. Остальные виды — по таблице выше (`showSpouseField`,
                  `showChildrenField`). */}
              {showSpouseField ? (
                <Field label="Супруг(а)" error={errors.spouseId?.message}>
                  <select {...register('spouseId')} className={inputClass} defaultValue={spouseDefault}>
                    <option value="">— не указан —</option>
                    {spouseOptions.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </Field>
              ) : null}
              {showChildrenField ? (
                <Field label="Дети" hint="Удерживайте Ctrl или Cmd для выбора нескольких">
                  <select {...register('childIds')} multiple size={4} className={`${inputClass} h-auto`}>
                    {childOptions.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </fieldset>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-white/20 px-4 py-2">
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSubmitting || mutation.isPending}
              className="rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-4 py-2 font-semibold disabled:opacity-60"
            >
              {mutation.isPending ? 'Сохраняем…' : 'Добавить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent';

/** Обёртка поля: подпись, подсказка и сообщение об ошибке, связанные через aria. */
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
