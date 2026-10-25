export const DNA_SECTIONS = ['dna', 'dna-matches', 'ydna', 'mtdna', 'dna-tools', 'dna-kits'];
export const SECTION_KEYS = { dna: 'overview', 'dna-matches': 'matches', ydna: 'y', mtdna: 'mt', 'dna-tools': 'tools', 'dna-kits': 'kits' };
export function kitLabel(p) {
  return [p.person || [p.given_name, p.surname].filter(Boolean).join(' '), p.testingCompany || p.testing_company, p.kitReference || p.kit_reference].filter(Boolean).join(' · ');
}
export function segmentCsv(result) {
  const rows = [['chromosome', 'start_bp_GRCh37', 'end_bp_GRCh37', 'candidate_HIR_cM', 'shared_callable_positions']];
  for (const s of result.segments) rows.push([s.chromosome, s.startPosition, s.endPosition, s.cm, s.snps]);
  return rows.map(row => row.join(',')).join('\r\n');
}
export function chromosomeRows(result) {
  const spans = result.chromosomeSpans || {};
  return Array.from({ length: 22 }, (_, i) => i + 1).map(chr => ({
    chr, end: spans[chr] || Math.max(1, ...result.segments.filter(s => s.chromosome === chr).map(s => s.endPosition)),
    segments: result.segments.filter(s => s.chromosome === chr)
  }));
}
