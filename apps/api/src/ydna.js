// Раздел Y-ДНК: отцовская линия по гаплогруппе.
//
// Гаплогруппа записывается в виде «R-M269» или «R1b1a2»: первая буква — ветвь
// дерева человечества, дальше уточнения. Ветвь даёт географическое
// происхождение линии, уточнения — насколько близко родство.
import { Router } from 'express';
import { getDb } from './db.js';
import { hiddenFromStrangers, privateDisplayName } from './privacy.js';
import { sharingSql } from './dnaConsent.js';
import { lineageConsentSql } from './dnaTools.js';
import { decideDisclosure, grantSql } from './dnaConsentGrants.js';
import { heavy } from './heavyLimits.js';

const router = Router();
const treeId = req => req.params.treeId;

async function assertTree(userId, id) {
  const { rows } = await getDb().query('select * from trees where id=$1 and owner_id=$2', [id, userId]);
  if (!rows[0]) { const e = new Error('TREE_NOT_FOUND'); e.status = 404; throw e; }
  return rows[0];
}

// Справочник основных ветвей Y-дерева: происхождение и где линия
// встречается сегодня. Ключи переводов, а не готовый текст — интерфейс трёхъязычный.
const BRANCHES = {
  A: { key: 'ydna-branch-A', ageKya: 235 },
  B: { key: 'ydna-branch-B', ageKya: 100 },
  C: { key: 'ydna-branch-C', ageKya: 53 },
  D: { key: 'ydna-branch-D', ageKya: 50 },
  E: { key: 'ydna-branch-E', ageKya: 65 },
  G: { key: 'ydna-branch-G', ageKya: 48 },
  H: { key: 'ydna-branch-H', ageKya: 48 },
  I: { key: 'ydna-branch-I', ageKya: 43 },
  J: { key: 'ydna-branch-J', ageKya: 43 },
  L: { key: 'ydna-branch-L', ageKya: 43 },
  N: { key: 'ydna-branch-N', ageKya: 36 },
  O: { key: 'ydna-branch-O', ageKya: 36 },
  Q: { key: 'ydna-branch-Q', ageKya: 32 },
  R: { key: 'ydna-branch-R', ageKya: 32 },
  T: { key: 'ydna-branch-T', ageKya: 43 }
};

// Нормализуем запись: убираем пробелы, приводим к верхнему регистру.
function normalizeHaplogroup(value) {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '');
}

// Цепочка уточнений: R-M269 → ['R', 'R-M269']; R1b1a2 → ['R', 'R1', 'R1B', 'R1B1', ...].
function haplogroupChain(hg) {
  const h = normalizeHaplogroup(hg);
  if (!h) return [];
  if (h.includes('-')) {
    const [branch, marker] = h.split('-');
    return marker ? [branch, branch + '-' + marker] : [branch];
  }
  const chain = [];
  for (let i = 1; i <= h.length; i++) {
    const part = h.slice(0, i);
    // Ступенями считаем буквы и цифровые группы, а не каждый символ.
    if (i === h.length || /[A-Z]/.test(h[i]) !== /[A-Z]/.test(h[i - 1])) chain.push(part);
  }
  return chain.length ? chain : [h];
}

// Насколько две гаплогруппы близки: доля совпавшей цепочки уточнений.
function chainMatch(a, b) {
  return normalizeHaplogroup(a) && normalizeHaplogroup(a) === normalizeHaplogroup(b) ? 1 : 0;
}

router.get('/trees/:treeId/ydna', ...heavy.ydna, async (req, res, next) => {
  try {
    await assertTree(req.user.id, treeId(req));

    const { rows: mine } = await getDb().query(
      `select d.id, d.y_haplogroup, d.testing_company, d.kit_reference, (${sharingSql('d')} and ${lineageConsentSql('d', 'y')}) as sharing,
              ${grantSql('d', 'disclosure')} as disclosure,
              n.given_name, n.surname
       from dna_profiles d
       left join persons p on p.id = d.person_id and p.deleted_at is null
       left join person_names n on n.person_id = p.id and n.is_primary = true
       where d.tree_id = $1 and d.created_by=$2 and d.deleted_at is null and d.y_haplogroup is not null and d.y_haplogroup <> ''`,
      [treeId(req), req.user.id]
    );

    const profiles = mine.map(p => {
      const chain = haplogroupChain(p.y_haplogroup);
      const branch = chain[0] || null;
      const info = branch ? BRANCHES[branch] : null;
      return {
        id: p.id,
        haplogroup: normalizeHaplogroup(p.y_haplogroup),
        chain,
        branch,
        branchKey: info ? info.key : null,
        branchAgeKya: info ? info.ageKya : null,
        person: [p.given_name, p.surname].filter(Boolean).join(' ') || null,
        testingCompany: p.testing_company,
        kitReference: p.kit_reference,
        // Флаг сравнения и активное согласие (dna_consents): без согласия набор не участвует.
        sharing: p.sharing,
        disclosure: p.disclosure
      };
    });

    // Совпадения по отцовской линии ищем только среди тех, кто дал согласие,
    // и только для своих наборов, которые тоже дали согласие на сравнение.
    const shared = profiles.filter(p => p.sharing);
    let matches = [];
    if (shared.length) {
      const { rows: others } = await getDb().query(
        `select d.id, d.y_haplogroup, t.name as tree_name, u.name as owner_name,
                n.given_name, n.surname, p.id as person_id, p.living_status, p.privacy_status,
                ${grantSql('d', 'disclosure')} as disclosure,
                (select dd.date_original from events dd
                  where dd.person_id = p.id and dd.event_type = 'death' limit 1) as death_date
         from dna_profiles d
         join trees t on t.id = d.tree_id
         join users u on u.id = t.owner_id
         left join persons p on p.id = d.person_id and p.deleted_at is null
         left join person_names n on n.person_id = p.id and n.is_primary = true
         where d.tree_id <> $1 and ${sharingSql('d')} and ${lineageConsentSql('d', 'y')}
           and d.y_haplogroup is not null and d.y_haplogroup <> ''`,
        [treeId(req)]
      );
      for (const my of shared) {
        for (const other of others) {
          const closeness = chainMatch(my.haplogroup, other.y_haplogroup);
          if (!closeness) continue;
          // Владелец и название дерева чужого набора — только если раскрытие дано у обеих сторон.
          const disclose = decideDisclosure({ inMyTree: false, own: my.disclosure, other: other.disclosure });
          matches.push({
            profileId: my.id,
            myHaplogroup: my.haplogroup,
            haplogroup: normalizeHaplogroup(other.y_haplogroup),
            // Живой или скрытый из чужого дерева — «<Private> Фамилия»
            // (решение владельца 02.10: чужим живые не показываются нигде).
            person: other.person_id && hiddenFromStrangers(other)
              ? privateDisplayName(other.surname)
              : [other.given_name, other.surname].filter(Boolean).join(' ') || null,
            treeName: disclose ? other.tree_name : null,
            ownerName: disclose ? other.owner_name : null,
            closeness: Math.round(closeness * 100)
          });
        }
      }
      matches.sort((a, b) => b.closeness - a.closeness);
      matches = matches.slice(0, 100);
    }

    res.json({ profiles, matches });
  } catch (e) { next(e); }
});

export default router;
