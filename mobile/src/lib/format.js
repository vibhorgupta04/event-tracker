/**
 * Formatting helpers for money and dates, using the device locale.
 */

/**
 * Format an amount in the user's currency, e.g. 1234.5 -> "₹1,234.50".
 * Falls back to "INR 1,234.50" if Intl does not know the currency.
 * @param {number} amount
 * @param {string} [currency='INR']
 */
export function formatMoney(amount, currency = 'INR') {
  const value = Number(amount) || 0;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

/**
 * Short date, e.g. "12 Dec 2026".
 * @param {string|Date} value
 */
export function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Long date, e.g. "14 December 2026".
 * @param {string|Date} value
 */
export function formatDateLong(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Up to two initials from a name, for avatars: "Asha Rao" -> "AR".
 * @param {string} name
 */
export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
