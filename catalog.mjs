export const SMOKE_PRODUCTS = Object.freeze([
  ['smoke-menu', 'Smoke Menu'],
  ['smoke-inscritos', 'Smoke Inscritos'],
  ['smoke-external', 'Smoke External'],
  ['smoke-free-fire', 'Smoke Free Fire'],
]);
export function initializeCatalog(state, time) {
  if (state.smokeCatalogVersion === 1) return 0;
  let count = 0;
  for (const [id, name] of SMOKE_PRODUCTS) {
    if (state.products.some(p => p.id === id)) continue;
    state.products.push({ id, name, description: '', category: 'Smoke', version: '', requirements: '', documentation: '', changelog: '', status: 'unavailable', published: false, archived: false, files: [], updatedAt: time });
    count++;
  }
  state.smokeCatalogVersion = 1;
  return count;
}
