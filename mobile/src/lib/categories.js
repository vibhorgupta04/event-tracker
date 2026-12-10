/**
 * Expense categories:
 *
 *   A copy of the server's list (backend/src/utils/categories.js) so the app
 *   can draw icons without a network round trip. Keep both lists in step.
 *   `icon` is an Ionicons name from @expo/vector-icons.
 */
export const CATEGORIES = [
  { key: 'food_drinks', label: 'Food & Drinks', icon: 'fast-food-outline', color: '#F97316' },
  { key: 'entertainment', label: 'Entertainment', icon: 'film-outline', color: '#A855F7' },
  { key: 'transportation', label: 'Transportation', icon: 'car-outline', color: '#3B82F6' },
  { key: 'home', label: 'Home', icon: 'home-outline', color: '#14B8A6' },
  { key: 'life', label: 'Life', icon: 'heart-outline', color: '#EC4899' },
  { key: 'utilities', label: 'Utilities', icon: 'flash-outline', color: '#EAB308' },
  { key: 'shopping', label: 'Shopping', icon: 'bag-handle-outline', color: '#6366F1' },
  { key: 'travel', label: 'Travel', icon: 'airplane-outline', color: '#0EA5E9' },
  { key: 'gifts', label: 'Gifts', icon: 'gift-outline', color: '#EF4444' },
  { key: 'decoration', label: 'Decoration', icon: 'color-palette-outline', color: '#84CC16' },
  { key: 'uncategorised', label: 'Uncategorised', icon: 'pricetag-outline', color: '#94A3B8' },
];

export const DEFAULT_CATEGORY = 'uncategorised';

/**
 * Category metadata by key; unknown keys get "Uncategorised".
 * @param {string} key
 */
export function getCategory(key) {
  return CATEGORIES.find((c) => c.key === key) || CATEGORIES[CATEGORIES.length - 1];
}
