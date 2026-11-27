export const MODULE_REGISTRY = Object.freeze([
  Object.freeze({
    id: 'main',
    owner: ['identity', 'messages'],
    router: 'home/messages',
    screen: 'CabinetView',
    menu: ['anniversaries', 'faith-history'],
    migrations: []
  }),
  Object.freeze({
    id: 'tree',
    owner: ['tree', 'tree-access'],
    router: 'genealogy/treeTools',
    screen: 'TreeCanvas',
    menu: ['my-tree', 'relationships', 'persons', 'photos'],
    migrations: []
  }),
  Object.freeze({
    id: 'dna',
    owner: ['dna', 'documents'],
    router: 'dna/dnaTools/ydna',
    screen: 'DnaView',
    menu: ['dna', 'dna-matches', 'ydna', 'mtdna', 'dna-tools', 'dna-kits'],
    migrations: []
  }),
  Object.freeze({
    id: 'search',
    owner: ['search'],
    router: 'search',
    screen: 'SearchPage',
    menu: ['search'],
    migrations: []
  }),
  Object.freeze({
    id: 'reference',
    owner: ['reference', 'admin'],
    router: 'grandmaRef',
    screen: 'AdminReference',
    menu: ['grandma'],
    migrations: []
  })
]);

export function enabledModuleIds() {
  return MODULE_REGISTRY.map(module => module.id);
}
