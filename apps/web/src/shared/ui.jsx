// Базовые элементы страниц кабинета: заголовок раздела, кнопка, пустое состояние.
import React from 'react';

export function PageTitle({ eyebrow, title, description, action }) { return <div className="page-title"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>; }
export function Button({ children, secondary, onClick, disabled }) { return <button className={secondary ? 'button secondary' : 'button'} onClick={onClick} disabled={disabled}>{children}</button>; }
export function EmptyState({ icon: Icon, title, text, action }) { return <div className="empty-state-large"><Icon size={48}/><h3>{title}</h3><p>{text}</p>{action}</div>; }
