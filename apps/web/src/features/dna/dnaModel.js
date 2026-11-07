export const DNA_SECTIONS = ['dna', 'dna-matches', 'ydna', 'mtdna', 'dna-tools', 'dna-kits'];
export const SECTION_KEYS = { dna: 'overview', 'dna-matches': 'matches', ydna: 'y', mtdna: 'mt', 'dna-tools': 'tools', 'dna-kits': 'kits' };
export function kitLabel(p) {
  return [p.person || [p.given_name, p.surname].filter(Boolean).join(' '), p.testingCompany || p.testing_company, p.kitReference || p.kit_reference].filter(Boolean).join(' · ');
}
export function segmentCsv(result) {
  const rows = [['chromosome', 'start_bp_GRCh37', 'end_bp_GRCh37', 'candidate_HIR_cM', 'shared_identical_markers']];
  for (const s of result.segments) rows.push([s.chromosome, s.startPosition, s.endPosition, s.cm, s.snps]);
  return rows.map(row => row.join(',')).join('\r\n');
}
// Группы родства для списка совпадений и сравнения наборов. Ключи приходят из двух словарей:
// rel-* (родство по дереву, relationKeyBetween) и dna-rel-* (оценка по сантиморганам, dnaMatcher).
// По cM нельзя надёжно отличить соседние степени, поэтому группы описывают диапазон, а не точное родство.
export const RELATION_GROUPS = ['parents-children', 'siblings', 'close', 'cousin1', 'cousin2', 'distant', 'other'];
export function relationGroupOfKey(key) {
  if (!key) return null;
  const k = String(key);
  if (k.startsWith('rel-')) {
    const n = k.slice(4);
    if (/^(father|mother|parent|son|daughter|child)$/.test(n)) return 'parents-children';
    if (/^(brother|sister|sibling|half-(brother|sister|sibling)-(paternal|maternal))$/.test(n)) return 'siblings';
    if (/^(grandfather|grandmother|grandparent|grandson|granddaughter|grandchild|nephew|niece|nephew-niece|uncle|aunt|uncle-aunt)$/.test(n)) return 'close';
    // Расширенная семья: двоюродные и вся линия «двоюродных» на одно поколение выше или ниже, прадеды, правнуки, двоюродные деды и внучатые племянники.
    if (n === 'cousin' || /^great-(grandfather|grandmother|grandparent|grandson|granddaughter|grandchild|uncle|aunt|uncle-aunt|nephew|niece|nephew-niece)$/.test(n)
      || /^cousin-(uncle|aunt|uncle-aunt|nephew|niece|nephew-niece)$/.test(n) || /^cousin-1-(older|younger)-\d+$/.test(n)) return 'cousin1';
    if (n === 'second-cousin' || /^cousin-2-(older|younger)-\d+$/.test(n)) return 'cousin2';
    if (/^(husband|wife|spouse)$/.test(n)) return 'other';
    return 'distant';
  }
  switch (k) {
    case 'dna-rel-parent-child': return 'parents-children';
    case 'dna-rel-sibling': return 'siblings';
    case 'dna-rel-close': return 'close';
    case 'dna-rel-first-cousin': return 'cousin1';
    case 'dna-rel-second-cousin': return 'cousin2';
    case 'dna-rel-third-cousin':
    case 'dna-rel-distant':
    case 'dna-rel-remote': return 'distant';
    default: return null;
  }
}
// Совпадение с человеком из своего дерева описывается деревом, остальные — оценкой по ДНК; без ключа (ручная запись) — «other».
export function matchGroup(m) {
  const key = m.in_my_tree && m.relation_word_key ? m.relation_word_key : m.relationship_key;
  return relationGroupOfKey(key) || 'other';
}
// Порядок внутри группы тот же, что у переданного списка (его сортирует вызывающий код); пустые группы скрыты.
export function groupMatches(matches) {
  return RELATION_GROUPS.map(group => ({ group, items: matches.filter(m => matchGroup(m) === group) })).filter(g => g.items.length > 0);
}
// Сравнение дерева и ДНК: 'same-person' | 'agree' | 'disagree' | 'unknown'.
// Дальние степени (cousin1..distant) перекрываются по cM (Shared cM Project), поэтому соседние группы в этой цепочке считаются согласованными.
const COMPARE_ORDER = ['parents-children', 'siblings', 'close', 'cousin1', 'cousin2', 'distant'];
export function compareVerdict({ samePerson, treeRelationKey, dnaRelationKey }) {
  if (samePerson) return 'same-person';
  const tree = relationGroupOfKey(treeRelationKey);
  const dna = relationGroupOfKey(dnaRelationKey);
  if (!tree || !dna || tree === 'other' || tree === 'distant') return 'unknown';
  const a = COMPARE_ORDER.indexOf(tree), b = COMPARE_ORDER.indexOf(dna);
  if (a < 0 || b < 0) return 'unknown';
  if (a === b) return 'agree';
  // Единокровные братья и сёстры в дереве — тоже «брат/сестра», а по ДНК (около 1750 cM) попадают в «близкие».
  if (tree === 'siblings' && dna === 'close') return 'agree';
  return Math.abs(a - b) === 1 && a >= 3 && b >= 3 ? 'agree' : 'disagree';
}
export function chromosomeRows(result) {
  const spans = result.chromosomeSpans || {};
  return Array.from({ length: 22 }, (_, i) => i + 1).map(chr => ({
    chr, end: spans[chr] || Math.max(1, ...result.segments.filter(s => s.chromosome === chr).map(s => s.endPosition)),
    segments: result.segments.filter(s => s.chromosome === chr)
  }));
}
