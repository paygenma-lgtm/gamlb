import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const api = read('../src/features/set-root-person/api/rootPersonApi.ts');
const button = read('../src/features/set-root-person/ui/SetRootPersonButton.tsx');
const drawer = read('../src/widgets/person-drawer/ui/PersonDrawer.tsx');
const app = read('../src/app/App.tsx');

test('главное лицо назначается PATCH /trees/:id с rootPersonId', () => {
  assert.match(api, /apiFetch\(`\/trees\/\$\{treeId\}`, \{ method: 'PATCH', body: \{ rootPersonId: personId \} \}\)/);
});

test('кнопка «Сделать главным» есть только у владельца, в панели не в режиме Альбом', () => {
  const owner = drawer.slice(drawer.indexOf('{readOnly ? null : ('), drawer.indexOf("t('drawer.showFamily')"));
  assert.match(owner, /<SetRootPersonButton[^>]*isRoot=\{person\.id === rootPersonId\}/);
  assert.match(drawer, /album \? null : \(/);
  assert.match(app, /\.\.\.\(role === 'owner' \? \{ onRootChanged: setRootPersonId \} : \{\}\)/);
});

test('у текущего главного вместо кнопки отметка, после сохранения экран берёт нового корня', () => {
  assert.match(button, /if \(isRoot\)[\s\S]{0,200}drawer\.isRoot/);
  assert.match(button, /onSuccess: \(\) => onChanged\(person\.id\)/);
  assert.match(app, /const \[rootPersonId, setRootPersonId\] = useState<string \| null>\(serverRootId\)/);
});

test('тексты кнопки есть на трёх языках', () => {
  for (const lang of ['ru', 'de', 'en']) {
    const dict = read(`../src/shared/i18n/${lang}.ts`);
    for (const key of ['drawer.setRoot', 'drawer.isRoot', 'drawer.setRootError']) {
      assert.ok(dict.includes(`'${key}'`), `${lang}: нет ${key}`);
    }
  }
});
