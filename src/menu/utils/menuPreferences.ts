import type { CategoryGroup, MenuItem, MenuPreferences } from '../types';

export const cleanText = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

const keyOf = (value: unknown) => typeof value === 'number' ? String(value) : cleanText(value);
const labelFor = (value: string) =>
  value.replace(/[-_]+/g, ' ').trim().replace(/\b\w/g, char => char.toUpperCase());

const preferenceFields = [
  'menuTypes', 'categories', 'themeColor', 'coverPhotoUrl', 'logoUrl', 'footerText',
  'darkMode', 'showPriceRange', 'expandOptions', 'paperView', 'dispatchTyeps',
  'dispatchTypes', 'resturantAddress', 'resturantPhone',
];

export function isMenuPreferences(value: unknown): value is MenuPreferences {
  return value !== null && typeof value === 'object' &&
    preferenceFields.some(key => Object.prototype.hasOwnProperty.call(value, key));
}

export function mergeMenuPreferences(...sources: Array<MenuPreferences | null>) {
  const merged: MenuPreferences = {};
  for (const source of sources) {
    if (!source) continue;
    const { dispatchTyeps, dispatchTypes, ...preferences } = source;
    Object.assign(merged, preferences);
    const methods = dispatchTypes ?? dispatchTyeps;
    if (methods != null) merged.dispatchTypes = methods;
  }
  return merged;
}

export function buildMenuMeta(items: MenuItem[], preferences: MenuPreferences) {
  const names = new Map<string, string>();
  const itemGroups = new Map<string, Set<string>>();
  for (const item of items) {
    const category = keyOf(item.category) || 'uncategorized';
    const group = keyOf(item.menuType) || 'menu';
    names.set(category, labelFor(category));
    if (!itemGroups.has(group)) itemGroups.set(group, new Set());
    itemGroups.get(group)?.add(category);
  }

  const categoryKeys = new Map<string, string>();
  for (const category of Object.values(preferences.categories ?? {})) {
    const id = keyOf(category?.id);
    const label = cleanText(category?.label);
    const key = names.has(id) ? id : names.has(label) ? label : '';
    if (!key) continue;
    categoryKeys.set(id, key);
    if (label && label !== key) names.set(key, label);
  }

  const ordered = new Set<string>();
  const groups: CategoryGroup[] = [];
  for (const [id, type] of Object.entries(preferences.menuTypes ?? {})) {
    const name = cleanText(type?.name) || 'Menu';
    if (type?.type === 'gallery') {
      const images = Array.isArray(type.images) ? type.images.map(cleanText).filter(Boolean) : [];
      if (images.length) groups.push({ id, name, type: 'gallery', categories: [], images });
      continue;
    }
    const categories = new Set<string>();
    for (const entry of Object.values(type?.categorieArrangment ?? {})) {
      const reference = keyOf(entry);
      const category = categoryKeys.get(reference) ?? reference;
      if (names.has(category)) categories.add(category);
    }
    for (const category of categories) ordered.add(category);
    if (categories.size) groups.push({ id, name, categories: Array.from(categories) });
  }

  for (const [id, group] of itemGroups) {
    const categories = Array.from(group).filter(category => !ordered.has(category));
    for (const category of categories) ordered.add(category);
    if (categories.length) groups.push({ id: 'items:' + id, name: labelFor(id), categories });
  }

  return {
    categories: Array.from(ordered, id => ({ id, name: names.get(id) ?? id })),
    groups,
  };
}
