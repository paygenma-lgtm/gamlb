// Раздел «История вероисповеданий»: одна страница, три вкладки.
// Тексты лежат в faithTexts.js на трёх языках; запросов к API и базе нет.
// Выбранная вкладка хранится только в состоянии страницы, в адрес не пишется.
import React, { useRef, useState } from 'react';
import { PageTitle } from '../../shared/ui.jsx';
import { useLang } from '../../i18n.jsx';
import { FAITH_TEXTS } from './faithTexts.js';
import './faith-history.css';

function FaithBlock({ block }) {
  const List = block.ordered ? 'ol' : 'ul';
  return <section className="faith-block">
    <h3>{block.title}</h3>
    {(block.paragraphs || []).map((text, index) => <p key={index}>{text}</p>)}
    {block.items && <List className="faith-list">
      {block.items.map((item, index) => <li key={index}>
        {item.label && <span className="faith-label">{item.label}: </span>}{item.text}
      </li>)}
    </List>}
  </section>;
}

export default function FaithHistoryView() {
  const { lang } = useLang();
  const texts = FAITH_TEXTS[lang] || FAITH_TEXTS.de;
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef([]);
  const count = texts.tabs.length;
  const current = texts.tabs[selected] || texts.tabs[0];

  function select(index) {
    setSelected(index);
    if (tabRefs.current[index]) tabRefs.current[index].focus();
  }

  // Клавиши по WAI-ARIA: стрелки и Home/End переключают вкладку и переносят фокус.
  function onKeyDown(event) {
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (selected + 1) % count;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (selected - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return;
    event.preventDefault();
    select(next);
  }

  return <div className="faith-page" lang={lang}>
    <PageTitle eyebrow={texts.eyebrow} title={texts.title} description=""/>
    <div className="faith-tabs" role="tablist" aria-label={texts.tablistLabel} onKeyDown={onKeyDown}>
      {texts.tabs.map((tab, index) => <button key={tab.id} type="button" role="tab"
        id={'faith-tab-' + tab.id} aria-selected={index === selected} aria-controls={'faith-panel-' + tab.id}
        tabIndex={index === selected ? 0 : -1} ref={element => { tabRefs.current[index] = element; }}
        className={'faith-tab' + (index === selected ? ' active' : '')}
        onClick={() => setSelected(index)}>{tab.label}</button>)}
    </div>
    <div className="panel faith-panel" role="tabpanel" id={'faith-panel-' + current.id}
      aria-labelledby={'faith-tab-' + current.id} tabIndex={0}>
      <p className="faith-intro">{current.intro}</p>
      {current.blocks.map((block, index) => <FaithBlock key={current.id + index} block={block}/>)}
    </div>
    <section className="panel faith-panel faith-literature">
      <h3>{texts.literatureTitle}</h3>
      <ul className="faith-list">
        {texts.literature.map((entry, index) => <li key={index}>{entry}</li>)}
      </ul>
    </section>
  </div>;
}
