// Фоновая очередь сравнения ДНК-тестов.
//
// Сравнение пары наборов — это слияние сотен тысяч маркеров, секунды процессорного
// времени. Делать это в обработчике HTTP-запроса нельзя: загрузка файла зависла бы
// на минуты. Поэтому загрузка только ставит задачу в очередь, а ответ уходит сразу.
//
// Очередь последовательная и живёт в процессе API: параллельные сравнения
// упёрлись бы в память (каждый набор — несколько мегабайт), а нагрузка здесь
// редкая — новый тест загружают не каждый день.
import path from 'node:path';
import fsp from 'node:fs/promises';
import { getDb } from './db.js';
import { buildGenotypeStore } from './dnaGenotypes.js';
import { compareGenotypeStores, estimateRelationshipKey } from './dnaMatcher.js';
import { hasActiveConsent, sharingSql } from './dnaConsent.js';

const pending = [];
let running = false;

export function enqueueProfileMatching(profileId) {
  if (!pending.includes(profileId)) pending.push(profileId);
  if (!running) drain();
}

async function drain() {
  running = true;
  try {
    while (pending.length) {
      const profileId = pending.shift();
      try {
        await processProfile(profileId);
      } catch (err) {
        console.error('[dna] сравнение не выполнено для набора', profileId, err.message);
        await getDb().query('update dna_profiles set match_status=$1 where id=$2', ['FAILED', profileId]).catch(() => {});
      }
    }
  } finally {
    running = false;
  }
}

// Имя, которое увидит другая сторона совпадения. Сырые данные, файл и адрес
// почты не раскрываются никогда — только подпись и цифры сегментов.
function displayFor(row) {
  const name = [row.given_name, row.surname].filter(Boolean).join(' ').trim();
  return name || row.testing_company || 'GAMLB';
}

async function loadProfile(profileId) {
  const { rows } = await getDb().query(
    `select d.*, n.given_name, n.surname
     from dna_profiles d
     left join persons p on p.id = d.person_id and p.deleted_at is null
     left join person_names n on n.person_id = p.id and n.is_primary = true
     where d.id = $1`,
    [profileId]
  );
  return rows[0] || null;
}

async function ensureGenotypeStore(profile) {
  if (profile.genotype_path) {
    try { await fsp.access(profile.genotype_path); return profile.genotype_path; } catch { /* файл пропал — построим заново */ }
  }
  if (!profile.raw_file_document_id) return null;
  const doc = (await getDb().query('select * from documents where id=$1', [profile.raw_file_document_id])).rows[0];
  if (!doc) return null;
  const outPath = path.join(path.dirname(doc.storage_path), 'geno-' + profile.id + '.bin');
  const report = await buildGenotypeStore(doc.storage_path, outPath);
  await getDb().query(
    'update dna_profiles set genotype_path=$1, genotype_snp_count=$2, genotype_built_at=now() where id=$3',
    [outPath, report.snpCount, profile.id]
  );
  return report.snpCount > 0 ? outPath : null;
}

async function upsertMatch(profileId, otherProfileId, name, result) {
  await getDb().query(
    `insert into dna_matches (profile_id, matched_profile_id, matched_name, estimated_relationship,
                              relationship_key, shared_cm, shared_segments, segment_count,
                              largest_segment_cm, is_auto, computed_at)
     values ($1,$2,$3,null,$4,$5,$6,$6,$7,true,now())
     on conflict (profile_id, matched_profile_id) where is_auto
     do update set matched_name=excluded.matched_name, relationship_key=excluded.relationship_key,
                   shared_cm=excluded.shared_cm, shared_segments=excluded.shared_segments,
                   segment_count=excluded.segment_count, largest_segment_cm=excluded.largest_segment_cm,
                   computed_at=now()`,
    [profileId, otherProfileId, name, estimateRelationshipKey(result.totalCm, result.coverage),
     result.totalCm, result.segmentCount, result.largestSegmentCm]
  );
}

async function processProfile(profileId) {
  const profile = await loadProfile(profileId);
  if (!profile) return;
  // Сравнение — только по явному согласию (флаг и активная запись в dna_consents):
  // без него файл даже не разбирается в набор генотипов.
  if (profile.share_for_matching !== true || !(await hasActiveConsent(profile.id))) {
    await getDb().query('update dna_profiles set match_status=$1 where id=$2', ['NOT_SHARED', profileId]);
    return;
  }
  await getDb().query('update dna_profiles set match_status=$1 where id=$2', ['RUNNING', profileId]);

  const myStore = await ensureGenotypeStore(profile);
  if (!myStore) {
    await getDb().query('update dna_profiles set match_status=$1 where id=$2', ['NO_DATA', profileId]);
    return;
  }

  const { rows: others } = await getDb().query(
    `select d.*, n.given_name, n.surname
     from dna_profiles d
     left join persons p on p.id = d.person_id and p.deleted_at is null
     left join person_names n on n.person_id = p.id and n.is_primary = true
     where d.id <> $1 and ${sharingSql('d')} and d.raw_file_document_id is not null`,
    [profileId]
  );

  const mine = await fsp.readFile(myStore);
  let found = 0;
  for (const other of others) {
    const otherStore = await ensureGenotypeStore(other);
    if (!otherStore) continue;
    const theirs = await fsp.readFile(otherStore);
    const result = compareGenotypeStores(mine, theirs);
    if (!result.segmentCount) continue;
    found++;
    // Запись создаётся с обеих сторон: каждый видит совпадение в своём кабинете.
    await upsertMatch(profile.id, other.id, displayFor(other), result);
    await upsertMatch(other.id, profile.id, displayFor(profile), result);
  }
  await getDb().query('update dna_profiles set match_status=$1 where id=$2', ['DONE:' + found, profileId]);
}

// Пересчёт всех наборов с согласием — например, после его получения.
export async function enqueueAllShared() {
  const { rows } = await getDb().query(
    `select d.id from dna_profiles d where ${sharingSql('d')} and d.raw_file_document_id is not null`
  );
  rows.forEach(r => enqueueProfileMatching(r.id));
  return rows.length;
}
