import { z } from 'zod';

/**
 * Даты в этом проекте не приводятся к `Date`: в архивных записях встречаются
 * неполные значения («1890», «ок. 1912», «до 1945»), и приведение их потеряет.
 * Поэтому проверяется только длина и отсутствие управляющих символов,
 * а разбором занимается сервер (`parseDate` в genealogy.js).
 */
const historicalDate = z
  .string()
  .trim()
  .max(40, 'Слишком длинная дата')
  .regex(/^[^\u0000-\u001f]*$/, 'Недопустимые символы')
  .optional()
  .or(z.literal(''));

const shortText = (max: number, label: string) =>
  z.string().trim().max(max, `${label}: не длиннее ${max} символов`);

/** UUID либо пустая строка — «связь не выбрана». */
const optionalPersonId = z
  .string()
  .uuid('Некорректный выбор')
  .optional()
  .or(z.literal(''));

export const personFormSchema = z.object({
  givenName: shortText(120, 'Имя').min(1, 'Имя обязательно'),
  surname: shortText(120, 'Фамилия').optional().or(z.literal('')),
  maidenName: shortText(120, 'Девичья фамилия').optional().or(z.literal('')),
  sex: z.enum(['male', 'female', 'unknown']).default('unknown'),
  livingStatus: z.enum(['living', 'deceased', 'unknown']).default('unknown'),
  birthDate: historicalDate,
  birthPlace: shortText(200, 'Место рождения').optional().or(z.literal('')),
  deathDate: historicalDate,
  deathPlace: shortText(200, 'Место смерти').optional().or(z.literal('')),

  // Родственные связи создаются отдельными запросами после создания карточки.
  motherId: optionalPersonId,
  fatherId: optionalPersonId,
  spouseId: optionalPersonId,
  childIds: z.array(z.string().uuid()).default([]),
  /**
   * Второй родитель при добавлении сына или дочери (решение владельца
   * 04.10): человек из списка супругов, пусто — «не указан», `__new__` —
   * добавить нового после сохранения ребёнка.
   */
  secondParentId: optionalPersonId.or(z.literal('__new__'))
})
  .refine((data) => !(data.livingStatus === 'living' && (data.deathDate || data.deathPlace)), {
    message: 'У живого человека не может быть даты или места смерти',
    path: ['deathDate']
  })
  .refine((data) => !data.motherId || data.motherId !== data.fatherId, {
    message: 'Мать и отец не могут быть одним человеком',
    path: ['fatherId']
  });

export type PersonFormValues = z.input<typeof personFormSchema>;
export type PersonFormOutput = z.output<typeof personFormSchema>;
