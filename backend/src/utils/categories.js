/**
 * Expense categories:
 *
 *   The fixed list every expense is filed under. It lives on the server so the
 *   API can validate `category` and the app can render the same labels,
 *   icons and colours (GET /categories). `icon` is an Ionicons name, which
 *   ships with @expo/vector-icons in the app.
 *
 *   `uncategorised` is the fallback: an expense saved without a category, or
 *   with one that no longer exists, is filed there.
 */
const CATEGORIES = Object.freeze([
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
]);

const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
const DEFAULT_CATEGORY = 'uncategorised';

/**
 * Map any input to a known category key; unknown or empty input becomes
 * `uncategorised` rather than an error.
 * @param {string|undefined} key
 * @returns {string}
 */
function normaliseCategory(key) {
  return CATEGORY_KEYS.includes(key) ? key : DEFAULT_CATEGORY;
}

module.exports = { CATEGORIES, CATEGORY_KEYS, DEFAULT_CATEGORY, normaliseCategory };
