import React from 'react';
import { useLang } from '../../i18n.jsx';
import { FORUM_RUBRIC_GROUPS, forumRubricKey } from '../../forumSections.js';

// Рубрикатор тем. Заголовок группы только раскрывает её листья; фильтром
// служат листья (несколько сразу — «И») и пункт «Без рубрики».
export default function ForumNavigation({
  rubrics, noRubric, openGroup, counts, unclassifiedCount,
  onToggleRubric, onToggleNoRubric, onToggleGroup, onReset
}) {
  const { t } = useLang();
  const filtered = rubrics.length > 0 || noRubric;

  return <nav className="forum-sidebar" aria-label={t('forum-rub-nav')}>
    <div className="forum-sidebar-title">{t('forum-rub-nav')}</div>
    {filtered && <button type="button" className="forum-nav-reset" onClick={onReset}>{t('forum-rub-reset')}</button>}
    <button type="button" aria-pressed={noRubric}
      className={'forum-nav-item' + (noRubric ? ' active' : '')} onClick={onToggleNoRubric}>
      <span>{t('forum-rub-none')}</span>
      {unclassifiedCount != null && <small>{unclassifiedCount}</small>}
    </button>
    {FORUM_RUBRIC_GROUPS.map(group => {
      const isOpen = openGroup === group.id;
      const selectedInGroup = group.leaves.filter(id => rubrics.includes(id)).length;
      return <div className="forum-nav-group" key={group.id}>
        <button type="button" aria-expanded={isOpen}
          className={'forum-nav-group-button' + (isOpen ? ' active' : '')} onClick={() => onToggleGroup(group.id)}>
          <span>{t(forumRubricKey(group.id))}</span>
          {selectedInGroup > 0 && <small>{selectedInGroup}</small>}
        </button>
        {isOpen && <div className="forum-nav-items">
          {group.leaves.map(id => {
            const active = rubrics.includes(id);
            return <button type="button" key={id} aria-pressed={active}
              className={'forum-nav-item' + (active ? ' active' : '')} onClick={() => onToggleRubric(id)}>
              <span>{t(forumRubricKey(id))}</span>
              {counts && <small>{counts[id] || 0}</small>}
            </button>;
          })}
        </div>}
      </div>;
    })}
  </nav>;
}
