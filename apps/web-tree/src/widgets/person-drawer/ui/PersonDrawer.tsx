import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchPersonNotes, personKeys } from '@/entities/person/api/personApi';
import type { Person } from '@/entities/person/model/types';
import type { Relationship } from '@/entities/relationship/model/types';
import { lifeSpan, shownName } from '@/entities/person/model/mappers';
import { useLang } from '@/shared/i18n/useLang';
import { PersonPhotoButton } from '@/features/person-photo/ui/PersonPhotoButton';
import { documentFileUrl, initialsOf } from '@/shared/lib/safe';
import { childrenOf, spousesOf } from '@/widgets/tree-canvas/model/layout';
import { DeletePersonButton } from '@/features/delete-person/ui/DeletePersonButton';
import { SetRootPersonButton } from '@/features/set-root-person/ui/SetRootPersonButton';
import { byBirthOldestFirst } from '../model/birthOrder';

type TabId = 'overview' | 'events' | 'relations' | 'notes';

// Список держит порядок и ключи; подписи берутся из словаря при отрисовке,
// иначе они застынут на языке, который был при загрузке модуля.
const TABS: Array<{ id: TabId; labelKey: string }> = [
  { id: 'overview', labelKey: 'drawer.tabOverview' },
  { id: 'events', labelKey: 'drawer.tabEvents' },
  { id: 'relations', labelKey: 'drawer.tabRelations' },
  { id: 'notes', labelKey: 'drawer.tabNotes' }
];

interface Props {
  person: Person;
  people: Person[];
  relationships: Relationship[];
  onClose: () => void;
  onSelectPerson: (id: string) => void;
  onEdit: (id: string) => void;
  /** «Показать семью»: человек, дети и внуки с супругами (№9, 03.10). */
  onShowFamily: (id: string) => void;
  /**
   * Вид «Альбом» (решение владельца 04.10): панель только для просмотра —
   * вместо правки, фото, «Показать семью» и удаления одна кнопка «Открыть в
   * древе»: работа с древом — в «Древе».
   */
  album?: boolean;
  onOpenInTree?: (id: string) => void;
  /**
   * Участник дерева, а не владелец (план 1.24): «Редактировать», «Заменить
   * фото» и «Удалить из дерева» не показываются — сервер их участнику не
   * выполнит.
   */
  readOnly?: boolean;
  /** Текущее главное лицо дерева; null — не назначено. */
  rootPersonId?: string | null;
  /** Владелец назначил этого человека главным. */
  onRootChanged?: (id: string) => void;
}

/**
 * Боковая панель человека с вкладками.
 *
 * Вкладки реализованы по шаблону WAI-ARIA Tabs: контейнер `tablist`, кнопки
 * `tab` с `aria-selected` и `aria-controls`, панели `tabpanel`. Между вкладками
 * ходят стрелками влево/вправо, Home и End прыгают на первую и последнюю —
 * табом при этом фокус уходит сразу в содержимое, как и предписывает шаблон.
 */
/**
 * Ключ статуса с учётом пола: по-русски «Умерла», а не «Умер», у женщины.
 *
 * В немецком и английском род здесь не различается, и оба ключа ведут к
 * одному слову. Это не дублирование, а разные понятия, которые совпали в
 * двух языках из трёх: объединить их значило бы сломать русский.
 */
function statusKey(person: Person): string {
  const female = person.sex === 'female';
  if (person.livingStatus === 'deceased') return female ? 'status.deceasedFemale' : 'status.deceasedMale';
  if (person.livingStatus === 'living') return female ? 'status.livingFemale' : 'status.livingMale';
  return 'status.unknown';
}

/** Ключ пола для подписи в панели. */
function sexKey(person: Person): string {
  if (person.sex === 'male') return 'sex.male';
  if (person.sex === 'female') return 'sex.female';
  return 'sex.unknown';
}

/** Ключ уровня приватности. */
function privacyKey(person: Person): string {
  if (person.privacyStatus === 'private') return 'privacy.private';
  if (person.privacyStatus === 'public') return 'privacy.public';
  return 'privacy.treeMembers';
}

export function PersonDrawer({
  person,
  people,
  relationships,
  onClose,
  onSelectPerson,
  onEdit,
  onShowFamily,
  album = false,
  onOpenInTree,
  readOnly = false,
  rootPersonId = null,
  onRootChanged
}: Props) {
  const { t } = useLang();
  const [active, setActive] = useState<TabId>('overview');
  const baseId = useId();
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  // Заметки грузятся, только когда открыта их вкладка; у скрытого живого их
  // нет, и сервер ничего не отдаст.
  const notesQuery = useQuery({
    queryKey: personKeys.notes(person.treeId, person.id),
    queryFn: ({ signal }) => fetchPersonNotes(person.treeId, person.id, signal),
    enabled: active === 'notes' && !person.privacyMasked
  });
  const personNotes = (notesQuery.data ?? []).filter((note) => note.kind === 'note');

  // Вкладка «Связи» — только супруги и дети (решение владельца 10.10, «5б»,
  // правило для всех пользователей); родители видны на самом древе.
  const relatives = useMemo(
    () => ({
      // Дети — по дате рождения, сверху старший (замечание владельца 10.10).
      children: byBirthOldestFirst(childrenOf(person.id, relationships), byId),
      spouses: spousesOf(person.id, relationships)
    }),
    [byId, person.id, relationships]
  );

  const handleTabKeys = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((tab) => tab.id === (event.target as HTMLElement).dataset['tabId']);
    if (index < 0) return;
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    const target = TABS[next];
    if (!target) return;
    setActive(target.id);
    document.getElementById(`${baseId}-tab-${target.id}`)?.focus();
  }, [baseId]);

  const avatarUrl = documentFileUrl(person.treeId, person.avatarDocumentId);
  // Файла может не быть на диске — тогда инициалы, а не битая картинка.
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => setAvatarFailed(false), [avatarUrl]);
  const name = shownName(person, { noName: t('card.noName'), hidden: t('card.hidden') });

  return (
    <aside
      role="complementary"
      aria-label={`${t('drawer.title')}: ${name}`}
      // На телефоне — лист снизу поверх всего. На широком экране панель
      // вписана в область холста (`<main>` задаёт `relative`): её верх — под
      // строкой инструментов дерева, низ — над подвалом.
      className="fixed inset-x-0 bottom-0 z-40 max-h-[70vh] overflow-y-auto rounded-t-2xl border-t border-white/10 bg-panel text-white md:absolute md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[300px] md:rounded-none md:border-l md:border-t-0"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <header className="flex items-start gap-3 border-b border-white/10 p-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10">
          {avatarUrl && !avatarFailed ? (
            <img src={avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setAvatarFailed(true)} />
          ) : person.privacyMasked ? (
            // Скрытый живой — силуэт без пола, как на карточке.
            <svg aria-hidden="true" width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" className="text-white/40">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
            </svg>
          ) : (
            <span aria-hidden="true">{initialsOf(name)}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{name}</h2>
          <p className="text-sm text-white/60">{person.privacyMasked ? t('drawer.hiddenData') : lifeSpan(person) || t('drawer.noYears')}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('drawer.close')} className="rounded-md p-1 text-white/70 hover:text-white">
          ✕
        </button>
      </header>

      <div role="tablist" aria-label={t('drawer.sections')} className="flex border-b border-white/10" onKeyDown={handleTabKeys}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            id={`${baseId}-tab-${tab.id}`}
            data-tab-id={tab.id}
            role="tab"
            type="button"
            aria-selected={active === tab.id}
            aria-controls={`${baseId}-panel-${tab.id}`}
            tabIndex={active === tab.id ? 0 : -1}
            onClick={() => setActive(tab.id)}
            className={`flex-1 px-3 py-2 text-sm ${active === tab.id ? 'border-b-2 border-accent font-semibold' : 'text-white/60'}`}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>

      <div id={`${baseId}-panel-${active}`} role="tabpanel" aria-labelledby={`${baseId}-tab-${active}`} tabIndex={0} className="p-4">
        {active === 'overview' ? (
          <dl className="space-y-2 text-sm">
            <Row label={t('drawer.number')} value={person.number > 0 ? String(person.number) : t('drawer.numberMissing')} />
            <Row label={t('drawer.sex')} value={t(sexKey(person))} />
            <Row label={t('drawer.status')} value={t(statusKey(person))} />
            {person.maidenName ? <Row label={t('drawer.maidenName')} value={person.maidenName} /> : null}
            <Row label={t('drawer.privacy')} value={t(privacyKey(person))} />
          </dl>
        ) : null}

        {active === 'events' ? (
          <dl className="space-y-2 text-sm">
            <Row label={t('drawer.birth')} value={[person.birthDate, person.birthPlace].filter(Boolean).join(', ') || t('drawer.empty')} />
            <Row label={t('drawer.death')} value={[person.deathDate, person.deathPlace].filter(Boolean).join(', ') || t('drawer.empty')} />
          </dl>
        ) : null}

        {active === 'relations' ? (
          <div className="space-y-4 text-sm">
            <RelativeList title={t('drawer.spouses')} ids={relatives.spouses} byId={byId} onSelect={onSelectPerson} />
            <RelativeList title={t('drawer.children')} ids={relatives.children} byId={byId} onSelect={onSelectPerson} />
          </div>
        ) : null}

        {active === 'notes' ? (
          <div className="space-y-3 text-sm">
            {personNotes.length > 0 ? (
              personNotes.map((note) => (
                <p key={note.id} className="whitespace-pre-line break-words text-white/85">
                  {note.body}
                </p>
              ))
            ) : (
              <p className="text-white/60">{notesQuery.isPending && !person.privacyMasked ? '…' : t('drawer.empty')}</p>
            )}
          </div>
        ) : null}

        {album && onOpenInTree ? (
          <button
            type="button"
            onClick={() => onOpenInTree(person.id)}
            className="mt-5 w-full rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-4 py-2 text-sm transition"
          >
            {t('drawer.openInTree')}
          </button>
        ) : null}
        {album ? null : (
          <>
            {readOnly ? null : (
              <>
                <button
                  type="button"
                  onClick={() => onEdit(person.id)}
                  className="mt-5 w-full rounded-lg border border-white/20 px-4 py-2 text-sm"
                >
                  {t('drawer.edit')}
                </button>

                {/* Загрузка фотографии (очередь 4.9, 25.09.2026). До неё на этом экране
                    фотографию можно было только смотреть: загружали её в старом виджете
                    на главной, куда вошедший больше не попадает. */}
                <PersonPhotoButton person={person} className="mt-3" />

                {onRootChanged ? (
                  <SetRootPersonButton person={person} isRoot={person.id === rootPersonId} onChanged={onRootChanged} />
                ) : null}
              </>
            )}

            {/* «Показать семью» — того же размера, что соседние кнопки (решение
                владельца 03.10, №9): на дереве остаются человек, его дети и внуки
                с супругами. */}
            <button
              type="button"
              onClick={() => onShowFamily(person.id)}
              className="mt-3 w-full rounded-lg border border-white/[.16] bg-white/[.06] text-[#cfe0ec] px-3 py-2 text-sm transition"
            >
              {t('drawer.showFamily')}
            </button>
    
            {/* Удаление — только здесь, с подтверждением; на карточке корзины нет намеренно. */}
            {readOnly ? null : (
              <div className="mt-3">
                <DeletePersonButton person={person} onDeleted={onClose} />
              </div>
            )}
          </>
        )}

        {/* Жена и дети — на «Обзоре», после кнопок, с отступом после
            «Удалить из дерева» (замечания владельца 10.10, №11: «в этой
            карточке должны быть жена и дети»; «отступ после кнопки
            Удалить из дерева»). */}
        {active === 'overview' ? (
          <div className="mt-6 space-y-4 text-sm">
            <RelativeList title={t('drawer.spouses')} ids={relatives.spouses} byId={byId} onSelect={onSelectPerson} />
            <RelativeList title={t('drawer.children')} ids={relatives.children} byId={byId} onSelect={onSelectPerson} />
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-36 shrink-0 text-white/55">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{value}</dd>
    </div>
  );
}

/**
 * Родственник в списке: фото, имя и дата рождения (замечание владельца
 * 10.10: «добавь дату рождения детей и жены и фото»). Фото — как в шапке
 * панели: нет файла — инициалы; у скрытого живого — силуэт и без даты.
 * При наведении вид не меняется (замечание владельца 10.10, №1).
 */
function RelativeRow({ relative, onSelect }: { relative: Person; onSelect: (id: string) => void }) {
  const { t } = useLang();
  const name = shownName(relative, { noName: t('card.noName'), hidden: t('card.hidden') });
  const avatarUrl = documentFileUrl(relative.treeId, relative.avatarDocumentId);
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => setAvatarFailed(false), [avatarUrl]);
  const born = relative.privacyMasked ? '' : relative.birthDate ?? '';
  return (
    <button type="button" onClick={() => onSelect(relative.id)} className="flex w-full items-center gap-3 rounded-md px-2 py-1 text-left">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-accent/40 bg-accent/10 text-xs">
        {avatarUrl && !avatarFailed ? (
          <img src={avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setAvatarFailed(true)} />
        ) : relative.privacyMasked ? (
          <svg aria-hidden="true" width="60%" height="60%" viewBox="0 0 24 24" fill="currentColor" className="text-white/40">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
          </svg>
        ) : (
          <span aria-hidden="true">{initialsOf(name)}</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{name}</span>
        {born ? <span className="block text-xs text-white/55">{born}</span> : null}
      </span>
    </button>
  );
}

/** Список родственников; каждый — кнопка перехода к его карточке. */
function RelativeList({
  title,
  ids,
  byId,
  onSelect
}: {
  title: string;
  ids: string[];
  byId: Map<string, Person>;
  onSelect: (id: string) => void;
}) {
  const { t } = useLang();
  return (
    <section>
      <h3 className="mb-1 text-white/55">{title}</h3>
      {ids.length === 0 ? (
        <p className="text-white/40">{t('drawer.noneListed')}</p>
      ) : (
        <ul className="space-y-1">
          {ids.map((id) => {
            const relative = byId.get(id);
            if (!relative) return null;
            return (
              <li key={id}>
                <RelativeRow relative={relative} onSelect={onSelect} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
