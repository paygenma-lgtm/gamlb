import { z } from 'zod';

/**
 * Форма правки карточки: те же поля, что при добавлении, но без связей —
 * связи правятся на дереве кнопками добавления родни и удалением.
 *
 * Даты не приводятся к `Date` по той же причине, что и при добавлении:
 * архивные значения вроде «ок. 1912» должны сохраниться как есть.
 */
const historicalDate = z
  .string()
  .trim()
  .max(40, 'Слишком длинная дата')
  .regex(/^[^\u0000-\u001f]*$/, 'Недопустимые символы');

const shortText = (max: number, label: string) =>
  z.string().trim().max(max, `${label}: не длиннее ${max} символов`);

/** Точность даты, как в форме MyHeritage (этап Б, 03.10). */
const precision = z.enum(['exact', 'approx', 'before', 'after']);
const dayPart = z.string().regex(/^(|0?[1-9]|[12]\d|3[01])$/, 'День 1–31');
const monthPart = z.string().regex(/^(|0?[1-9]|1[0-2])$/, 'Месяц 1–12');
const yearPart = z.string().trim().regex(/^(|\d{4})$/, 'Год — четыре цифры');

export const editPersonSchema = z
  .object({
    givenName: shortText(100, 'Имя').min(1, 'Имя обязательно'),
    surname: shortText(100, 'Фамилия'),
    patronymic: shortText(100, 'Отчество'),
    maidenName: shortText(100, 'Девичья фамилия'),
    birthDatePrecision: precision,
    birthDay: dayPart,
    birthMonth: monthPart,
    birthYear: yearPart,
    deathDatePrecision: precision,
    deathDay: dayPart,
    deathMonth: monthPart,
    deathYear: yearPart,
    burialPlace: shortText(200, 'Место захоронения'),
    sex: z.enum(['male', 'female', 'unknown']),
    livingStatus: z.enum(['living', 'deceased', 'unknown']),
    privacyStatus: z.enum(['private', 'tree_members', 'public']),
    // Номер в GRANDMA: «#1605340» или «1605340», в базу — без «#».
    grandmaNumber: z
      .string()
      .trim()
      .transform((v) => v.replace(/^#/, ''))
      .refine((v) => v === '' || /^[0-9]{1,10}$/.test(v), 'GRANDMA №: только цифры'),
    birthDate: historicalDate,
    birthPlace: shortText(200, 'Место рождения'),
    deathDate: historicalDate,
    deathPlace: shortText(200, 'Место смерти')
  })
  .refine((data) => !(data.livingStatus === 'living' && (data.deathDate || data.deathYear || data.deathPlace)), {
    message: 'У живого человека не может быть даты или места смерти',
    path: ['deathDate']
  });

export type EditPersonValues = z.input<typeof editPersonSchema>;
export type EditPersonOutput = z.output<typeof editPersonSchema>;
