// Страница тарифов на вкладке «Тариф и использование» (D76): три карточки из GET /api/plans, текущий
// тариф помечен. Выбора и оплаты нет — платежей нет (D15), у остальных тарифов подпись «Скоро».
// Только чтение; цены, лимиты и возможности берутся из данных, в коде их нет.
import React, { useState, useEffect } from 'react';
import { Check } from 'lucide-react';
import { apiFetch } from '../../shared/api.js';
import { useLang } from '../../i18n.jsx';
import { featureKeys, formatExpiry, formatLimit, formatPrice, isCurrentPlan, isPaidPlan } from './plansFormat.js';

function PlanTile({ plan, userPlan }) {
  const { t, lang } = useLang();
  const current = isCurrentPlan(plan, userPlan);
  const paid = isPaidPlan(plan);
  const price = formatPrice(plan.price, plan.currency, lang);
  const expiry = current && paid && userPlan ? formatExpiry(userPlan.expiresAt, lang) : null;
  const unlimited = t('cab-plans-unlimited');
  const features = featureKeys(plan.features);
  return (
    <article className={'plan-tile' + (current ? ' current' : '')} aria-current={current ? 'true' : undefined}>
      <header>
        <h3>{plan.name}</h3>
        <span className={'plan-tag' + (current ? ' on' : '')}>{current ? t('cab-plans-current') : t('cab-plans-soon')}</span>
      </header>
      <p className="plan-price">{price === null ? t('o-free') : price}</p>
      {current && <p className="plan-status">{paid ? t('cab-plans-active') + (expiry ? ' · ' + t('cab-plans-until') + ' ' + expiry : '') : t('cab-plans-free-status')}</p>}
      <dl className="plan-limits">
        <div><dt>{t('cab-plans-people')}</dt><dd>{formatLimit(plan.max_people, lang, unlimited)}</dd></div>
        <div><dt>{t('cab-plans-trees')}</dt><dd>{formatLimit(plan.max_trees, lang, unlimited)}</dd></div>
      </dl>
      {features.length > 0 && (
        <ul className="plan-features" aria-label={t('cab-plans-includes')}>
          {features.map(key => <li key={key}><Check size={15} aria-hidden="true"/>{t('plan-feat-' + key)}</li>)}
        </ul>
      )}
    </article>
  );
}

export default function PlansGrid({ plan }) {
  const { t } = useLang();
  const [state, setState] = useState({ loading: true, plans: [], error: '' });

  useEffect(() => {
    let cancelled = false;
    apiFetch('/plans')
      .then(body => { if (!cancelled) setState({ loading: false, plans: Array.isArray(body && body.plans) ? body.plans : [], error: '' }); })
      .catch(e => { if (!cancelled) setState({ loading: false, plans: [], error: (e.body && e.body.error) || e.message }); });
    return () => { cancelled = true; };
  }, []);

  const { loading, plans, error } = state;
  return (
    <section className="plans-grid-wrap">
      {loading && <p className="muted">{t('b-loading')}</p>}
      {error && <p className="form-error">{t('x-error') + error}</p>}
      {!loading && !error && plans.length === 0 && <p className="muted">{t('cab-plans-empty')}</p>}
      {plans.length > 0 && (
        <div className="plans-grid">
          {plans.map(p => <PlanTile key={p.id || p.name} plan={p} userPlan={plan}/>)}
        </div>
      )}
    </section>
  );
}
