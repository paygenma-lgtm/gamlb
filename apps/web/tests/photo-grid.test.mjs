import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(
  new URL('../src/features/sources-gallery/SourcesGalleryView.jsx', import.meta.url),
  'utf8'
);
const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');

test('photo grid uses reduced thumbnails while detail view keeps originals', () => {
  const grid = source.slice(
    source.indexOf("function PhotosView"),
    source.indexOf("function PhotoDetailModal")
  );
  const detail = source.slice(source.indexOf("function PhotoDetailModal"));

  assert.match(grid, /documents\/' \+ d\.id \+ '\/thumbnail'/);
  assert.doesNotMatch(grid, /documents\/' \+ d\.id \+ '\/file'/);
  assert.match(detail, /documents\/' \+ doc\.id \+ '\/file'/);
});

test('photo grain is softened only in the grid tile', () => {
  assert.match(css, /\.photo-tile img\{[^}]*filter:blur\(\.55px\)/);
  assert.match(css, /\.photo-tile img\{[^}]*transform:scale\(1\.01\)/);
  assert.doesNotMatch(css, /filter:blur\([^)]*\)[^}]*modal/);
});

test('photo tiles and enlarged photos use a landscape contain box', () => {
  const detail = source.slice(source.indexOf("function PhotoDetailModal"));
  assert.match(detail, /className="photo-detail-image"/);
  assert.match(css, /\.photo-tile\{[^}]*aspect-ratio:3 \/ 2/);
  assert.match(css, /\.photo-detail-image\{[^}]*aspect-ratio:3 \/ 2[^}]*object-fit:contain/);
});
