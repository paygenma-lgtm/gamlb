// Мелкие помощники для отображения персон и дат.
export const displayName = person => [person.given_name, person.surname].filter(Boolean).join(' ') || '';
export const yearOf = dateStr => { const m = String(dateStr || '').match(/(\d{4})/); return m ? m[1] : null; };
export const initialsOf = name => (name || '?').trim().split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);
