-- 004_place_catalog_periods.sql
-- Периоды и библиография каталога.
--
-- Здесь только небольшой фиксированный набор справочных строк: девять периодов
-- и четыре источника первого этапа. Места, маршруты и события НЕ загружаются
-- миграцией — они грузятся вручную скриптом apps/api/scripts/seed-place-catalog.js
-- с проверкой и явным подтверждением.
--
-- Миграция идемпотентна: on conflict (slug) do nothing.

insert into historical_periods
  (slug, sort_order, scope, year_from, year_to, date_precision, historical_status,
   title_ru, title_de, title_en,
   subtitle_ru, subtitle_de, subtitle_en,
   summary_ru, summary_de, summary_en, confidence_level)
values
  ('netherlands-early-anabaptism', 1, 'netherlands', 1525, 1536, 'range', 'ended',
   'Ранний анабаптизм',
   'Frühes Täufertum',
   'Early Anabaptism',
   'Нидерланды и Нижняя Германия, 1525–1536',
   'Niederlande und Norddeutschland, 1525–1536',
   'The Netherlands and Northern Germany, 1525–1536',
   'Раннее распространение анабаптистских идей и групп в нидерландско-нижненемецком пространстве до того, как сложилась устойчивая меннонитская идентичность. Группы этого времени не следует задним числом называть меннонитскими: движение было неоднородным, а мирное направление оформилось позже.',
   'Frühe Verbreitung täuferischer Ideen und Gruppen im niederländisch-niederdeutschen Raum, bevor sich eine feste mennonitische Identität herausbildete. Die Gruppen dieser Zeit sollten nicht rückwirkend als mennonitisch bezeichnet werden: Die Bewegung war uneinheitlich, die friedliche Richtung entstand später.',
   'The early spread of Anabaptist ideas and groups across the Dutch and Low German area, before a settled Mennonite identity had formed. Groups of this time should not be called Mennonite retrospectively: the movement was diverse, and the peaceful strand took shape later.',
   'secondary'),

  ('netherlands-mennonite-formation', 2, 'netherlands', 1536, 1574, 'range', 'ended',
   'Формирование меннонитских общин и гонения',
   'Bildung mennonitischer Gemeinden und Verfolgung',
   'Formation of Mennonite Congregations and Persecution',
   'Нидерланды и Нижняя Германия, 1536–1574',
   'Niederlande und Norddeutschland, 1536–1574',
   'The Netherlands and Northern Germany, 1536–1574',
   'Время деятельности Menno Simons и консолидации мирного направления движения. Период отмечен гонениями и рассеянием общин, а также первыми переселениями в сторону Северной Германии и Вислы.',
   'Die Zeit der Tätigkeit von Menno Simons und der Festigung der friedlichen Richtung der Bewegung. Der Zeitraum ist von Verfolgung und Zerstreuung der Gemeinden geprägt sowie von ersten Wanderungen Richtung Norddeutschland und Weichsel.',
   'The period of Menno Simons and the consolidation of the peaceful strand of the movement. It is marked by persecution and the dispersal of congregations, and by the first moves towards Northern Germany and the Vistula.',
   'secondary'),

  ('netherlands-toleration-vistula-links', 3, 'netherlands', 1574, 1650, 'range', 'ended',
   'Терпимость, развитие и связи с Вислой',
   'Duldung, Entwicklung und Verbindungen zur Weichsel',
   'Toleration, Development, and Vistula Links',
   'Нидерланды и Нижняя Германия, 1574–1650',
   'Niederlande und Norddeutschland, 1574–1650',
   'The Netherlands and Northern Germany, 1574–1650',
   'Укрепление нидерландских общин в условиях большей терпимости и складывание устойчивых связей с Северной Германией, Пруссией и Вислинской дельтой. Нидерландские общины при этом продолжают существовать и развиваться.',
   'Festigung der niederländischen Gemeinden unter größerer Duldung und Ausbildung dauerhafter Verbindungen nach Norddeutschland, Preußen und in das Weichseldelta. Die niederländischen Gemeinden bestehen und entwickeln sich dabei weiter.',
   'Dutch congregations grow stronger under greater toleration, and lasting links with Northern Germany, Prussia and the Vistula delta take shape. Dutch congregations continue to exist and develop throughout.',
   'secondary'),

  ('netherlands-congregations-transregional-links', 4, 'netherlands', 1650, 1750, 'range', 'ended',
   'Общины и трансрегиональные связи',
   'Gemeinden und überregionale Verbindungen',
   'Congregations and Transregional Networks',
   'Нидерланды и Нижняя Германия, 1650–1750',
   'Niederlande und Norddeutschland, 1650–1750',
   'The Netherlands and Northern Germany, 1650–1750',
   'Развитие нидерландских общин, их внутренние направления и продолжение семейных, церковных, языковых и книжных контактов с прусско-вислинским пространством. Связи этого времени по большей части не являются переселением.',
   'Entwicklung der niederländischen Gemeinden, ihrer inneren Richtungen sowie Fortdauer familiärer, kirchlicher, sprachlicher und buchbezogener Kontakte zum weichselpreußischen Raum. Die Verbindungen dieser Zeit sind überwiegend keine Wanderung.',
   'Dutch congregations develop their own internal strands, while family, church, linguistic and publishing contacts with the Vistula-Prussian area continue. Most links of this period are not migration.',
   'secondary'),

  ('netherlands-late-prussian-context', 5, 'netherlands', 1750, 1789, 'range', 'ended',
   'Поздний нидерландско-прусский контекст',
   'Später niederländisch-preußischer Zusammenhang',
   'Late Dutch-Prussian Context',
   'Нидерланды и Нижняя Германия, 1750–1789',
   'Niederlande und Norddeutschland, 1750–1789',
   'The Netherlands and Northern Germany, 1750–1789',
   'Время перед переселением части прусских меннонитов в Российскую империю. Непосредственным исходным регионом этого переселения была прусская среда, а не Нидерланды; нидерландские общины остаются связанными с ней, но не являются прямым источником миграции в Россию.',
   'Die Zeit vor der Auswanderung eines Teils der preußischen Mennoniten in das Russische Reich. Unmittelbare Herkunftsregion dieser Auswanderung war der preußische Raum, nicht die Niederlande; die niederländischen Gemeinden bleiben damit verbunden, sind aber nicht der direkte Ausgangspunkt der Migration nach Russland.',
   'The years before part of the Prussian Mennonite population moved to the Russian Empire. The immediate region of departure was the Prussian setting rather than the Netherlands; Dutch congregations remain connected to it but are not the direct source of the migration to Russia.',
   'secondary'),

  ('netherlands-modern-continuity', 6, 'netherlands', 1789, null, 'range', 'continuing',
   'Продолжение нидерландских меннонитских общин',
   'Fortbestand niederländischer mennonitischer Gemeinden',
   'Continuing Dutch Mennonite Communities',
   'Нидерланды, 1789 — настоящее время',
   'Niederlande, 1789 bis heute',
   'The Netherlands, 1789 to the present',
   'Нидерландские общины продолжали существовать и после переселений в Пруссию и Россию: миграция была уходом части людей, а не концом нидерландской истории движения. В 1811 году создана Algemene Doopsgezinde Sociëteit — объединение ряда региональных меннонитских союзов. Это институциональное объединение уже существовавших общин, а не дата появления меннонитов в Нидерландах. Нидерландские общины действуют до настоящего времени.',
   'Die niederländischen Gemeinden bestanden auch nach den Auswanderungen nach Preußen und Russland fort: Die Wanderung war der Weggang eines Teils der Menschen, nicht das Ende der niederländischen Geschichte der Bewegung. 1811 entstand die Algemene Doopsgezinde Sociëteit, ein Zusammenschluss mehrerer regionaler mennonitischer Verbände. Dies ist ein institutioneller Zusammenschluss bereits bestehender Gemeinden, kein Datum der Entstehung der Mennoniten in den Niederlanden. Die niederländischen Gemeinden bestehen bis heute.',
   'Dutch congregations continued to exist after the migrations to Prussia and Russia: the migration was the departure of part of the people, not the end of the Dutch history of the movement. In 1811 the Algemene Doopsgezinde Sociëteit was formed, a union of several regional Mennonite associations. This is an institutional union of congregations that already existed, not a date of origin for Mennonites in the Netherlands. Dutch congregations are active to the present day.',
   'secondary'),

  ('prussia-vistula', 7, 'prussia', 1540, 1789, 'range', 'ended',
   'Пруссия и Вислинская дельта',
   'Preußen und Weichseldelta',
   'Prussia and the Vistula Delta',
   null, null, null,
   'Второй этап раздела. Не заполняется на текущем шаге.',
   'Zweiter Abschnitt des Bereichs. Wird in diesem Schritt nicht befüllt.',
   'Second stage of the section. Not populated at this step.',
   'secondary'),

  ('imperial-russia-ukraine', 8, 'imperial_russia_ukraine', 1789, 1917, 'range', 'ended',
   'Российская империя и Украина',
   'Russisches Reich und Ukraine',
   'Imperial Russia and Ukraine',
   null, null, null,
   'Третий этап раздела. Не заполняется на текущем шаге.',
   'Dritter Abschnitt des Bereichs. Wird in diesem Schritt nicht befüllt.',
   'Third stage of the section. Not populated at this step.',
   'secondary'),

  ('soviet-period', 9, 'soviet_russia', 1917, 1956, 'range', 'ended',
   'Советский период',
   'Sowjetische Zeit',
   'Soviet Period',
   null, null, null,
   'Четвёртый этап раздела. Не заполняется на текущем шаге.',
   'Vierter Abschnitt des Bereichs. Wird in diesem Schritt nicht befüllt.',
   'Fourth stage of the section. Not populated at this step.',
   'secondary'),

  ('turkestan', 10, 'turkestan', 1880, 1956, 'range', 'ended',
   'Туркестан',
   'Turkestan',
   'Turkestan',
   null, null, null,
   'Пятый этап раздела. Не заполняется на текущем шаге.',
   'Fünfter Abschnitt des Bereichs. Wird in diesem Schritt nicht befüllt.',
   'Fifth stage of the section. Not populated at this step.',
   'secondary')
on conflict (slug) do nothing;

insert into place_catalog_sources
  (slug, title, author, publication, url, source_type, confidence_level, note)
values
  ('gameo-emden',
   'Emden (Niedersachsen, Germany)',
   null,
   'Global Anabaptist Mennonite Encyclopedia Online (GAMEO)',
   'https://gameo.org/index.php?title=Emden_(Niedersachsen,_Germany)',
   'web_reference', 'secondary',
   'Справочная статья. Тексты не воспроизводятся, используется только для проверки утверждений.'),

  ('mennlex-amsterdam',
   'Amsterdam',
   null,
   'Mennonitisches Lexikon (MennLex)',
   'https://www.mennlex.de/doku.php?id=loc:amsterdam',
   'web_reference', 'secondary',
   'Справочная статья. Тексты не воспроизводятся, используется только для проверки утверждений.'),

  ('mennlex-menno-simons',
   'Simons, Menno (Simonszoon)',
   null,
   'Mennonitisches Lexikon (MennLex)',
   'https://www.mennlex.de/doku.php?id=art:simons_simonszoon_menno',
   'web_reference', 'secondary',
   'Справочная статья. Тексты не воспроизводятся, используется только для проверки утверждений.'),

  ('north-german-groups-overview',
   'Обзор ранних северонемецких групп: Восточная Фризия, Нижняя Эльба, Нижний Рейн',
   null,
   null,
   null,
   'secondary_literature', 'secondary',
   'Библиографическая запись без URL: конкретное издание не указано владельцем. Пробел зафиксирован в report-missing-data.csv.')
on conflict (slug) do nothing;


-- Строки периодов могли быть вставлены более ранней версией миграции, когда
-- набор значений был другим. on conflict do nothing их не трогает, поэтому
-- датировка и исторический статус выставляются отдельно. Тексты не переписываются.
update historical_periods p set date_precision = v.precision, historical_status = v.status, updated_at = now()
from (values
  ('netherlands-early-anabaptism', 'range', 'ended'),
  ('netherlands-mennonite-formation', 'range', 'ended'),
  ('netherlands-toleration-vistula-links', 'range', 'ended'),
  ('netherlands-congregations-transregional-links', 'range', 'ended'),
  ('netherlands-late-prussian-context', 'range', 'ended'),
  ('netherlands-modern-continuity', 'range', 'continuing'),
  ('prussia-vistula', 'range', 'ended'),
  ('imperial-russia-ukraine', 'range', 'ended'),
  ('soviet-period', 'range', 'ended'),
  ('turkestan', 'range', 'ended')
) as v(slug, precision, status)
where p.slug = v.slug
  and (p.date_precision is distinct from v.precision or p.historical_status is distinct from v.status);
