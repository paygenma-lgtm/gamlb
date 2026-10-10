/**
 * Типы человека. Разделены на два слоя:
 *  - `PersonDto` — ровно то, что отдаёт Express API (snake_case, поля из SQL-джойна
 *    persons + person_names + events birth/death);
 *  - `Person` — доменная модель приложения (camelCase, без null в необязательных полях).
 * Смешивать их нельзя: изменится SQL — правится только маппер, а не всё приложение.
 */

/** Пол в базе хранится строкой; API допускает отсутствие значения. */
export type Sex = 'male' | 'female' | 'unknown';

/** Статус «жив/умер» — колонка persons.living_status. */
export type LivingStatus = 'living' | 'deceased' | 'unknown';

/** Уровень приватности карточки — колонка persons.privacy_status. */
export type PrivacyStatus = 'private' | 'tree_members' | 'public';

/** Ответ GET /api/trees/:treeId/people (одна строка). */
export interface PersonDto {
  id: string;
  /**
   * Сквозной номер персоны (колонка persons.number, bigint).
   *
   * Драйвер pg отдаёт bigint строкой, чтобы не потерять точность за пределами
   * Number.MAX_SAFE_INTEGER, поэтому здесь допускаются оба вида. Сужение до
   * числа делает маппер.
   */
  number: string | number;
  tree_id: string;
  living_status: string | null;
  privacy_status: string | null;
  sex: string | null;
  /** Номер в GRANDMA, только цифры (миграция 019). */
  grandma_number?: string | null;
  avatar_document_id: string | null;
  avatar_offset_x: number | null;
  avatar_offset_y: number | null;
  avatar_scale: number | null;
  created_at: string;
  given_name: string | null;
  surname: string | null;
  maiden_name: string | null;
  /** Отчество; сервер отдаёт его владельцу (этап Б формы, 03.10). */
  patronymic?: string | null;
  birth_date: string | null;
  birth_date_precision: string | null;
  birth_place: string | null;
  death_date: string | null;
  death_date_precision?: string | null;
  death_place: string | null;
  /** Место захоронения — событие 'burial'. */
  burial_place?: string | null;
  /**
   * Сервер скрыл данные живого человека от того, кто не владеет деревом
   * (решение владельца 02.10): из имени остались фамилия и девичья фамилия.
   */
  privacyMasked?: boolean;
}

/**
 * Кадрирование фотографии, заданное владельцем дерева при загрузке.
 *
 * Все три значения — проценты, как их хранит база (`persons.avatar_offset_x`,
 * `avatar_offset_y`, `avatar_scale`): середина фотографии — 50, масштаб без
 * увеличения — 100. В CSS они превращаются в `object-position` и `scale()`.
 */
export interface AvatarTransform {
  /** Точка кадра по горизонтали, проценты: 0 — левый край, 50 — середина. */
  offsetX: number;
  /** Точка кадра по вертикали, проценты. */
  offsetY: number;
  /** Увеличение в процентах: 100 — без увеличения. */
  scale: number;
}

/** Человек в терминах приложения. */
export interface Person {
  id: string;
  /** Сквозной номер персоны: короткая ссылка на запись, в отличие от uuid. */
  number: number;
  treeId: string;
  givenName: string;
  surname: string;
  maidenName?: string;
  /** Готовая для показа строка «Имя Фамилия»; пустая, если имени нет вовсе. */
  fullName: string;
  sex: Sex;
  livingStatus: LivingStatus;
  privacyStatus: PrivacyStatus;
  /** Номер в GRANDMA без «#». */
  grandmaNumber?: string;
  birthDate?: string;
  birthDatePrecision?: string;
  birthPlace?: string;
  deathDate?: string;
  deathDatePrecision?: string;
  deathPlace?: string;
  patronymic?: string;
  burialPlace?: string;
  avatarDocumentId?: string;
  avatar: AvatarTransform;
  createdAt: string;
  /** Данные скрыты сервером: показывается «<Скрыто> Фамилия (девичья)». */
  privacyMasked?: boolean;
}

/** Тело POST/PATCH /api/trees/:treeId/people — camelCase, как ждёт zod-схема на сервере. */
export interface PersonInput {
  givenName: string;
  surname?: string;
  sex?: Sex;
  livingStatus?: LivingStatus;
  privacyStatus?: PrivacyStatus;
  /** Пустая строка очищает номер. */
  grandmaNumber?: string;
  birthDate?: string;
  birthDatePrecision?: string;
  birthPlace?: string;
  deathDate?: string;
  deathDatePrecision?: string;
  deathPlace?: string;
  patronymic?: string;
  maidenName?: string;
  burialPlace?: string;
}
